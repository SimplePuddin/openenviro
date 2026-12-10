/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useEffect, useState, type ComponentType } from "react"
import type { ComparisonResultProps } from "./ScenarioComparisonResults"
import { comparisonBasis } from "../../../../packages/core/src/_scenarioComparisonBasis"
import type { SavedScenario } from "../../../../packages/core/src/scenarioLibrary"
import "./scenarioComparison.css"
import type { ComparisonFilter } from "../scenarioStudio"
import "../scenarioStudio.css"

type Props = { records: readonly SavedScenario[] }
const fmt = (value: number | null) => value === null ? "—" : value.toLocaleString(oeLocale(), { maximumFractionDigits: 2 })
const basis = comparisonBasis()
export default function ScenarioComparison({ records }: Props) {
  const language=useOpenEnviroLanguage()
  const t=language==='tr'?{loading:'Yerel karşılaştırma yükleniyor…',loadFailed:'Karşılaştırma yüklenemedi.',retry:'Tekrar dene'}:language==='de'?{loading:'Lokaler Vergleich wird geladen…',loadFailed:'Vergleich konnte nicht geladen werden.',retry:'Erneut versuchen'}:{loading:'Loading local comparison…',loadFailed:'Could not load comparison.',retry:'Retry'}
  const [filter,setFilter]=useState<ComparisonFilter>("all")
  const [exportNotice,setExportNotice]=useState("")

  const [firstId,setFirstId] = useState("")
  const [secondId,setSecondId] = useState("")
  const first = records.find(r=>r.id===firstId) ?? records[0]
  const second = records.find(r=>r.id===secondId && r.id!==first?.id) ?? records.find(r=>r.id!==first?.id)
  const hasPair=!!first&&!!second
  const [Results,setResults]=useState<ComponentType<ComparisonResultProps>|null>(null)
  const [failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0)
  useEffect(()=>{
    if(!hasPair||Results)return
    let active=true
    void import('./ScenarioComparisonResults').then(module=>{if(active)setResults(()=>module.default)}).catch(()=>{if(active)setFailed(true)})
    return()=>{active=false}
  },[hasPair,Results,attempt])
  return <section className="oe-scenario-compare" id="scenario-comparison" aria-labelledby="oe-comparison-title" data-oe-comparison-runtime={!hasPair?"idle":Results?"ready":failed?"failed":"loading"}>
    <p className="eyebrow">{oeText("DECISION SUPPORT / COMMON BASIS V1")}</p>
    <h3 id="oe-comparison-title">{oeText("Compare saved scenarios")}</h3>
    <p>{oeText("Compare two saved city inputs without changing the active workspace. Both are recalculated with the same fixed reference engineering assumptions, not the current lab settings.")}</p>
    {records.length<2?<p className="oe-comparison-note">{oeText("Save at least two scenarios in My Scenarios to start a comparison.")}</p>:<>
      <div className="oe-comparison-selects">
        <div><label htmlFor="oe-compare-a">{oeText("Baseline")}</label><select id="oe-compare-a" value={first?.id??""} onChange={e=>setFirstId(e.target.value)}>{records.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
        <div><label htmlFor="oe-compare-b">{oeText("Alternative")}</label><select id="oe-compare-b" value={second?.id??""} onChange={e=>setSecondId(e.target.value)}>{records.filter(x=>x.id!==first?.id).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      </div>
      <button type="button" onClick={()=>{if(first&&second){setFirstId(second.id);setSecondId(first.id)}}}>{oeText("Swap baseline and alternative")}</button>
      {first&&second&&Results?<Results first={first} second={second} filter={filter} setFilter={setFilter} exportNotice={exportNotice} setExportNotice={setExportNotice}/>:hasPair?<div role={failed?'alert':'status'}>{failed?<>{t.loadFailed} <button type="button" onClick={()=>{setFailed(false);setAttempt(n=>n+1)}}>{t.retry}</button></>:t.loading}</div>:null}
    </>}
    <details className="oe-comparison-basis"><summary>{oeText("Common engineering assumptions")}</summary>
      <p>{oeText("Fixed rectangular Sakarya landfill: ")}{basis.geometry.baseLength} × {basis.geometry.baseWidth} m, {basis.geometry.height} m high, 1V:{basis.geometry.sideSlope}H, {fmt((basis.geometry.supportAreaFraction??0)*100)}% additional support area. Density {basis.compactedDensity} t/m³, cover {basis.coverFraction*100}% of waste volume, target reserve {basis.reserveFraction*100}%.</p>
      <p>{oeText("Manual L₀ ")}{basis.gas.methanePotential} m³/t, k {basis.gas.decayRate} yr⁻¹, methane {basis.gas.methaneFraction*100}% by volume. Gas collection {basis.gas.management.collectionFraction*100}%, cover oxidation {basis.gas.management.coverOxidationFraction*100}%, energy allocation {basis.gas.management.energyFractionOfCollected*100}%, flare destruction {basis.gas.management.flareDestructionFraction*100}%. Collection starts {basis.collectionDelayYears} years after opening and ends {basis.collectionYearsAfterClosure} years after closure. Gas projection includes {basis.gas.postClosureYears} post-closure years.</p>
      <p>{oeText("Generator ")}{fmt(basis.gas.energy.installedCapacityKW??null)} kW, electrical efficiency {basis.gas.energy.electricalEfficiency*100}%, availability {basis.gas.energy.availabilityFraction*100}%, auxiliaries {basis.gas.energy.parasiticFraction*100}%, engine methane destruction {basis.gas.energy.methaneDestructionFraction*100}%. Methane LHV {basis.gas.energy.methaneLhvMJPerM3} MJ/m³, density {basis.gas.climate.methaneDensityKgPerM3} kg/m³. GWP {basis.gas.climate.methaneGwp}; electricity displacement {basis.gas.climate.electricityDisplacementTCO2ePerMWh} tCO₂e/MWh, heat displacement {basis.gas.climate.heatDisplacementTCO2ePerMWh} tCO₂e/MWh.</p>
      <p>{oeText("These are illustrative common parameters, not saved laboratory settings or measured site values. Fleet requirements and compost facility sizing are not compared because their engineering-specific inputs are not yet stored. Not a full life-cycle assessment or a recommended final design.")}</p>
    </details>
  </section>
}
