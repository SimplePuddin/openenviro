/** In-memory ownership of the live shared city. Historical transactions and archives stay pinned. */
import type {CityScenario} from './cityScenario.ts'
import type {WorkspaceMode} from './cityWorkspace.ts'
import type {ProjectDocument} from './projectSchema.ts'
import {createProjectSession,applyProjectScenario,navigateProjectHistory,setProjectMode,type ProjectSession,type ProjectApplyOptions} from './projectTransactions.ts'
import {assertCheckedProjectionRows} from './checkedWaste.ts'

function checked(session:ProjectSession):ProjectSession{
 const {scenario,schedule}=session.workspace.result
 assertCheckedProjectionRows(scenario.projection,schedule.rows)
 return session
}
export type CityProposal=Readonly<{expectedRevision:number;next:ProjectSession}>
/** Only the trusted application owner can commit. An exported/copy/foreign proposal
 * has no authority. Prepare never publishes inputs, results or history. */
export function createProjectOwner(scenario:CityScenario,document?:ProjectDocument){
 let head=checked(createProjectSession(scenario,document)),pending:CityProposal|null=null
 const read=()=>head
 const publish=(next:ProjectSession)=>{pending=null;head=next;return head}
 return Object.freeze({
  read,
  propose(expectedRevision:number,scenario:CityScenario,options:Omit<ProjectApplyOptions,'expectedRevision'>={}):CityProposal{
   pending=null
   if(expectedRevision!==head.revision)throw new RangeError('The active project changed. Capture it again before applying.')
   const before=head,next=checked(applyProjectScenario(before,scenario,{...options,expectedRevision}))
   if(head!==before||pending)throw new RangeError('The project changed during preparation.')
   return pending=Object.freeze({expectedRevision,next})
  },
  commit(proposal:CityProposal):ProjectSession{
   if(!pending||proposal!==pending||pending.expectedRevision!==head.revision)throw new RangeError('The project proposal is no longer current.')
   return publish(pending.next)
  },
  navigate(direction:'undo'|'redo',expectedRevision:number):ProjectSession{
   pending=null
   if(direction!=='undo'&&direction!=='redo')throw new RangeError('Unknown history direction.')
   if(expectedRevision!==head.revision)throw new RangeError('The active project changed. Capture it again before applying.')
   return publish(checked(navigateProjectHistory(head,direction,expectedRevision)))
  },
  setMode(mode:WorkspaceMode):ProjectSession{
   if(mode===head.workspace.mode)return head
   return publish(setProjectMode(head,mode))
  }
 })
}
