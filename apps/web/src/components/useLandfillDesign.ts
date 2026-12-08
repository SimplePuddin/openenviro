import { useLayoutEffect, useState } from "react"
import { useCityWorkspace } from "./cityContext"
import { cityConnections, resolveWorkspaceProjection } from "../../../../packages/core/src/cityWorkspace"
import type { LandfillProjectionInput } from "../../../../packages/core/src/landfillWaste"
import { resolveLandfillProjectionBasis } from "../../../../packages/core/src/landfillProjectionLink"
import type { LandfillProjectionSource, WasteProjectionSnapshot } from "../../../../packages/core/src/landfillProjectionLink"
import { captureLiveLandfill, type LiveLandfillRecord } from "../../../../packages/core/src/liveLandfillRecord"
import { calculateLandfillScenario, sakaryaLandfillScenario } from "../../../../packages/core/src/landfillScenario"
import type { LandfillScenarioInput } from "../../../../packages/core/src/landfillScenario"
import { syntheticLandfillScenario } from "../../../../packages/core/src/syntheticExpertDefaults"
import { useExpertProvenance } from "./useExpertProvenance"
import {landfillSettingsDraft,type LandfillSettings} from '../engineeringLabAdapters'

export type Mode = LandfillScenarioInput["sizingMode"]
export function defaultDraft(historical=false) {
  const i = historical?sakaryaLandfillScenario():syntheticLandfillScenario()
  const p = i.projection, g = i.geometry, s = i.stress
  return {
    baseYear: String(p.baseYear), population: String(p.basePopulation), growth: String(p.annualPopulationGrowth*100),
    startYear: String(p.startYear), endYear: String(p.endYear), wasteRate: String(p.baseWasteRate), wasteGrowth: String((p.annualWasteRateGrowth??0)*100),
    recycling: String(p.recyclingFraction*100), compost: String(p.compostFractionOfResidual*100), rejects: String((p.compostRejectFraction??0)*100), days: String(p.daysInYear??365),
    density: String(i.compactedDensity), cover: String(i.coverFraction*100), reserve: String(i.reserveFraction*100),
    length: String(g.baseLength), width: String(g.baseWidth), height: String(g.height), slope: String(g.sideSlope),
    support: String((g.supportAreaFraction??0)*100), ratio: String(i.aspectRatio), increment: String(i.dimensionIncrement),
    land: String((i.maxSiteArea??0)/10000), lift: String(i.liftHeight), phase: String(i.yearsPerPhase),
    stressDensity: String(s.compactedDensity), stressCover: String(s.coverFraction*100),
    stressRejects: String(s.compostRejectFraction*100), stressGrowth: String(s.annualPopulationGrowth*100)
  }
}
export type Draft = ReturnType<typeof defaultDraft>
function numeric(d: Draft, key: keyof Draft) {
  const raw = d[key], value = Number(raw)
  if (!raw.trim() || !Number.isFinite(value)) throw new RangeError(`Enter a finite value for ${key}.`)
  return value
}
function inputFromDraft(d: Draft, mode: Mode, source: LandfillProjectionSource, snapshot: WasteProjectionSnapshot | null, referenceYear: string, sharedProjection: LandfillProjectionInput | null): LandfillScenarioInput {
  const n = (key: keyof Draft) => numeric(d,key)
  const pct = (key: keyof Draft) => n(key)/100
  const projection=resolveWorkspaceProjection(sharedProjection,()=>{
    const basis=resolveLandfillProjectionBasis(source,d,snapshot,referenceYear)
    const startYear=n("startYear"),endYear=n("endYear")
    if(endYear-startYear+1>200)throw new RangeError("The interactive lab supports up to 200 operating years.")
    return {...basis,annualPopulationGrowth:pct("growth"),startYear,endYear,annualWasteRateGrowth:pct("wasteGrowth"),compostRejectFraction:pct("rejects"),daysInYear:n("days")}
  })
  return {
    projection,
    compactedDensity: n("density"), coverFraction: pct("cover"), reserveFraction: pct("reserve"),
    geometry: { baseLength: mode === "manual" ? n("length") : 1, baseWidth: mode === "manual" ? n("width") : 1,
      height: n("height"), sideSlope: n("slope"), supportAreaFraction: pct("support") },
    sizingMode: mode, aspectRatio: n("ratio"), dimensionIncrement: n("increment"), maxSiteArea: n("land")*10000,
    liftHeight: n("lift"), yearsPerPhase: n("phase"),
    stress: { compactedDensity: n("stressDensity"), coverFraction: pct("stressCover"), compostRejectFraction: pct("stressRejects"), annualPopulationGrowth: pct("stressGrowth") }
  }
}
export function useLandfillDesign(wasteSnapshot: WasteProjectionSnapshot | null) {
  const {state,engineering}=useCityWorkspace()
  const sharedProjection=cityConnections(state)?.landfill??null
  const [source,setSource] = useState<LandfillProjectionSource>("manual")
  const [referenceYear,setReferenceYear] = useState("")
  const [draft,setDraft] = useState(()=>defaultDraft())
  const [mode,setMode] = useState<Mode>("manual")
  const basis=useExpertProvenance({draft,mode,referenceYear})
  let result:ReturnType<typeof calculateLandfillScenario>|null=null, record:LiveLandfillRecord|null=null, error=""
  try {
    const input=inputFromDraft(draft,mode,source,wasteSnapshot,referenceYear,sharedProjection)
    const computed=calculateLandfillScenario(input)
    const captured=captureLiveLandfill(input,computed,sharedProjection!==null?"connected-city":source)
    result=computed;record=captured
  } catch(e){error=e instanceof Error?e.message:"Invalid landfill scenario."}
  useLayoutEffect(()=>engineering.registerLandfill({
    read:()=>{
      const i=record?.input
      const input:LandfillSettings|null=i?{compactedDensity:i.compactedDensity,coverFraction:i.coverFraction,reserveFraction:i.reserveFraction,geometry:{...i.geometry,supportAreaFraction:i.geometry.supportAreaFraction!},sizingMode:i.sizingMode,aspectRatio:i.aspectRatio,dimensionIncrement:i.dimensionIncrement,maxSiteArea:i.maxSiteArea!,liftHeight:i.liftHeight,yearsPerPhase:i.yearsPerPhase,stress:i.stress}:null
      return {input,status:basis.status,token:JSON.stringify({draft,mode,source,referenceYear,provenance:basis.snapshot})}
    },
    prepare:value=>{
      const next=landfillSettingsDraft(draft,value),original={...draft},provenance={...basis.snapshot}
      return {nextToken:JSON.stringify({draft:next.draft,mode:next.mode,source,referenceYear,provenance:{...provenance,baseline:''}}),
        apply:()=>{setDraft(next.draft);setMode(next.mode);basis.markEdited()},
        restore:()=>{setDraft(original);setMode(mode);basis.restore(provenance)}}
    }
  }))
  return {source,setSource,referenceYear,setReferenceYear,draft,setDraft,mode,setMode,result,record,error,sharedProjection,basis}
}
