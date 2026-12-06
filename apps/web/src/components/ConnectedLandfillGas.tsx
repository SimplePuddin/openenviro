import { WorkspacePage } from "./WorkspaceView"
import LandfillLab from "./LandfillLab"
import { useDashboardReport } from "./dashboardContext"
import { landfillDashboardReport } from "../../../../packages/core/src/cityDashboard"
import GasLab from "./GasLab"
import { useLandfillDesign } from "./useLandfillDesign"
import type { WasteProjectionSnapshot } from "../../../../packages/core/src/landfillProjectionLink"
import { gasWasteSnapshot } from "../../../../packages/core/src/gasWasteLink"

/** A single baseline landfill calculation supplies both sibling labs. */
export default function ConnectedLandfillGas({wasteSnapshot,hideLandfill=false,hideGas=false}:{wasteSnapshot:WasteProjectionSnapshot|null;hideLandfill?:boolean;hideGas?:boolean}) {
  const design=useLandfillDesign(wasteSnapshot)
  useDashboardReport(landfillDashboardReport(design.result,design.error))
  return <>
    <WorkspacePage page="landfill" hidden={hideLandfill}><LandfillLab wasteSnapshot={wasteSnapshot} design={design}/></WorkspacePage>
    <WorkspacePage page="gas" hidden={hideGas}><GasLab landfillSnapshot={gasWasteSnapshot(design.result)}/></WorkspacePage>
  </>
}
