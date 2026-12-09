import { useState } from 'react'
import { expertAssumptionStatus, type ExpertOrigin } from '../../../../packages/core/src/syntheticExpertDefaults'

/** Local input provenance is independent of a connected city's mass/projection. */
export function useExpertProvenance(snapshot:unknown,initiallyEdited=false) {
  const current=JSON.stringify(snapshot)
  const [basis,setBasis]=useState(()=>({origin:'synthetic' as ExpertOrigin,baseline:initiallyEdited?'':current}))
  return {origin:basis.origin,status:expertAssumptionStatus(basis.origin,basis.baseline,current),snapshot:basis,
    restore:(snapshot:typeof basis)=>setBasis({...snapshot}),
    markEdited:()=>setBasis({...basis,baseline:''}),
    select:(origin:ExpertOrigin,next:unknown)=>setBasis({origin,baseline:JSON.stringify(next)})}
}
