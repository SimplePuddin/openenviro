import { useState, type ReactNode } from "react"
import { applyCityScenario, createCityWorkspace, setCityWorkspaceMode, type WorkspaceMode } from "../../../../packages/core/src/cityWorkspace"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import { CityContext } from "./cityContext"
import { initialDemoScenario } from "../guidedProject"
export default function CityProvider({children}:{children:ReactNode}) {
  const [state,setState]=useState(()=>createCityWorkspace(initialDemoScenario()))
  const setMode=(mode:WorkspaceMode)=>setState(old=>setCityWorkspaceMode(old,mode))
  const apply=(scenario:CityScenario)=>{
    // Validate synchronously so the form can report a failed transaction.
    const next=applyCityScenario(state,scenario)
    setState(old=>({...next,mode:old.mode}))
    return next.result.scenario
  }
  return <CityContext.Provider value={{state,setMode,apply}}>{children}</CityContext.Provider>
}
