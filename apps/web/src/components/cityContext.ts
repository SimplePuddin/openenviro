import { createContext, useContext } from "react"
import type { CityWorkspaceState, WorkspaceMode } from "../../../../packages/core/src/cityWorkspace"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import type {ProjectDocument} from '../../../../packages/core/src/projectDocument'
import type {ProjectApplyOptions} from '../../../../packages/core/src/projectTransactions'
import type {EngineeringBridge} from '../engineeringBridge'
import type {OperationsBridge} from '../operationsBridge'
import type {TransportBridge} from '../transportBridge'
import type {MaterialsBridge} from '../materialsBridge'
import type {WaterBridge} from '../waterBridge'
import type {MrfBridge} from '../mrfBridge'
export type CityContextValue={state:CityWorkspaceState;document:ProjectDocument;revision:number;canUndo:boolean;canRedo:boolean;capture:()=>{document:ProjectDocument;revision:number};setMode:(mode:WorkspaceMode)=>void;apply:(scenario:CityScenario,options?:ProjectApplyOptions)=>CityScenario;prepareApply:(scenario:CityScenario,options?:ProjectApplyOptions)=>{scenario:CityScenario;commit:()=>CityScenario};navigate:(direction:'undo'|'redo',expected?:number)=>CityScenario;engineering:EngineeringBridge;operations:OperationsBridge;transport:TransportBridge;materials:MaterialsBridge;water:WaterBridge;mrf:MrfBridge}
export const CityContext=createContext<CityContextValue|null>(null)
export function useCityWorkspace(){const value=useContext(CityContext);if(!value)throw new Error("CityProvider is missing.");return value}
