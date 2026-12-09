import { useRef, useState, type ReactNode } from "react"
import { type WorkspaceMode } from "../../../../packages/core/src/cityWorkspace"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import {createProjectSession,setProjectMode,applyProjectScenario,navigateProjectHistory,type ProjectApplyOptions,type ProjectSession} from '../../../../packages/core/src/projectTransactions'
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
  const [session,setSession]=useState(()=>createProjectSession(initialDemoScenario(),projectDocumentFromDraft(initialDemoDraft())))
  const [engineering]=useState(createEngineeringBridge)
  const [operations]=useState(()=>createOperationsBridge(engineering))
  const [transport]=useState(()=>createTransportBridge(operations))
  const [materials]=useState(()=>createMaterialsBridge(transport))
  const [water]=useState(()=>createWaterBridge(materials))
  const [mrf]=useState(()=>createMrfBridge(materials,water))
  const active=useRef(session)
  const commit=(next:ProjectSession)=>{active.current=next;setSession(next);return next.workspace.result.scenario}
  const setMode=(mode:WorkspaceMode)=>{commit(setProjectMode(active.current,mode))}
  const apply=(scenario:CityScenario,options?:ProjectApplyOptions)=>commit(applyProjectScenario(active.current,scenario,options))
  const navigate=(direction:'undo'|'redo',expected?:number)=>commit(navigateProjectHistory(active.current,direction,expected))
  const capture=()=>({document:active.current.document,revision:active.current.revision})
  return <CityContext.Provider value={{state:session.workspace,document:session.document,revision:session.revision,canUndo:session.past.length>0,canRedo:session.future.length>0,capture,setMode,apply,navigate,engineering,operations,transport,materials,water,mrf}}>{children}</CityContext.Provider>
}
