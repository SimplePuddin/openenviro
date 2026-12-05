import { createContext, useContext } from "react"
import type { CityWorkspaceState, WorkspaceMode } from "../../../../packages/core/src/cityWorkspace"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
export type CityContextValue={state:CityWorkspaceState;setMode:(mode:WorkspaceMode)=>void;apply:(scenario:CityScenario)=>CityScenario}
export const CityContext=createContext<CityContextValue|null>(null)
export function useCityWorkspace(){const value=useContext(CityContext);if(!value)throw new Error("CityProvider is missing.");return value}
