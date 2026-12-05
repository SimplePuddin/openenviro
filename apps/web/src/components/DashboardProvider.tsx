import { useState, type ReactNode } from "react"
import type { DashboardReports } from "../../../../packages/core/src/cityDashboard"
import { DashboardReadContext, DashboardWriteContext } from "./dashboardContext"
export default function DashboardProvider({children}:{children:ReactNode}){
  const [reports,setReports]=useState<DashboardReports>({})
  return <DashboardWriteContext.Provider value={setReports}><DashboardReadContext.Provider value={reports}>{children}</DashboardReadContext.Provider></DashboardWriteContext.Provider>
}
