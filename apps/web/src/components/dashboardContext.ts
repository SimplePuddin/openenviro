import { createContext, useContext, useEffect, type Dispatch, type SetStateAction } from "react"
import { publishDashboardReport, type DashboardReport, type DashboardReports } from "../../../../packages/core/src/cityDashboard"
import { useCityWorkspace } from "./cityContext"

// Separate contexts: the lab publishers do not subscribe to report updates.
export const DashboardReadContext=createContext<DashboardReports>({})
export const DashboardWriteContext=createContext<Dispatch<SetStateAction<DashboardReports>>|null>(null)
export function useDashboardReports(){return useContext(DashboardReadContext)}
export function useDashboardReport(report:DashboardReport){
  const {state}=useCityWorkspace()
  const publish=useContext(DashboardWriteContext)
  // These are small plain-data snapshots. Stable serialization avoids effects
  // triggered merely by freshly allocated results from the same lab inputs.
  const signature=JSON.stringify(report)
  useEffect(()=>{
    if(publish&&state.mode==="connected"){
      const next=JSON.parse(signature) as DashboardReport
      publish(old=>publishDashboardReport(old,state,next))
    }
  },[publish,state,signature])
}
