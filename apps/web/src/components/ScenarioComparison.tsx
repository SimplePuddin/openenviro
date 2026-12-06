/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage, oeEngineeringMessage } from "../i18n/languageStore"
import { useMemo, useState } from "react"
import { compareCityScenarios, comparisonBasis } from "../../../../packages/core/src/scenarioComparison"
import type { SavedScenario } from "../../../../packages/core/src/scenarioLibrary"
import "./scenarioComparison.css"
import { comparisonCsv, comparisonFilter, filterComparison, studioText, type ComparisonFilter } from "../scenarioStudio"
import "../scenarioStudio.css"

type Props = { records: readonly SavedScenario[] }
const fmt = (value: number | null) => value === null ? "—" : value.toLocaleString(oeLocale(), { maximumFractionDigits: 2 })
const signed = (value: number) => `${value > 0 ? "+" : ""}${fmt(value)}`
const basis = comparisonBasis()
export default function ScenarioComparison({ records }: Props) {
  const t=studioText(useOpenEnviroLanguage())
  const [filter,setFilter]=useState<ComparisonFilter>("all")
  const [exportNotice,setExportNotice]=useState("")

  const [firstId,setFirstId] = useState("")
  const [secondId,setSecondId] = useState("")
  const first = records.find(r=>r.id===firstId) ?? records[0]
  const second = records.find(r=>r.id===secondId && r.id!==first?.id) ?? records.find(r=>r.id!==first?.id)
  const comparison = useMemo(()=>{
    if(!first||!second)return {result:null,error:""}
    try {return {result:compareCityScenarios(first.scenario,second.scenario),error:""}}
    catch(e) {return {result:null,error:e instanceof Error?e.message:String(e)}}
  },[first,second])
  const r = comparison.result
  const visibleRows=r?filterComparison(r.rows,filter):[]
  const download=()=>{
    if(!r||!first||!second)return
    let url:string|undefined
    try{
      url=URL.createObjectURL(new Blob([comparisonCsv(r.rows,first,second)],{type:"text/csv;charset=utf-8"}))
      const a=document.createElement("a");a.href=url;a.download="openenviro-scenario-comparison.csv";document.body.appendChild(a)
      try{a.click();setExportNotice(t.exportReady)}finally{a.remove()}
    }catch{setExportNotice(t.exportFailed)}finally{if(url){const objectUrl=url;window.setTimeout(()=>URL.revokeObjectURL(objectUrl),1000)}}
  }
  const land = r?.rows.find(m=>m.key==='totalLandfill')
  const landMax = r ? Math.max(r.baseline.metrics.totalLandfill,r.alternative.metrics.totalLandfill,1) : 1
  return <section className="oe-scenario-compare" id="scenario-comparison" aria-labelledby="oe-comparison-title">
    <p className="eyebrow">{oeText("DECISION SUPPORT / COMMON BASIS V1")}</p>
    <h3 id="oe-comparison-title">{oeText("Compare saved scenarios")}</h3>
    <p>{oeText("Compare two saved city inputs without changing the active workspace. Both are recalculated with the same fixed reference engineering assumptions, not the current lab settings.")}</p>
    {records.length<2?<p className="oe-comparison-note">{oeText("Save at least two scenarios in My Scenarios to start a comparison.")}</p>:<>
      <div className="oe-comparison-selects">
        <div><label htmlFor="oe-compare-a">{oeText("Baseline")}</label><select id="oe-compare-a" value={first?.id??""} onChange={e=>setFirstId(e.target.value)}>{records.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
        <div><label htmlFor="oe-compare-b">{oeText("Alternative")}</label><select id="oe-compare-b" value={second?.id??""} onChange={e=>setSecondId(e.target.value)}>{records.filter(x=>x.id!==first?.id).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      </div>
      <button type="button" onClick={()=>{if(first&&second){setFirstId(second.id);setSecondId(first.id)}}}>{oeText("Swap baseline and alternative")}</button>
      {comparison.error&&<p className="oe-comparison-warning" role="alert">{oeText("Comparison unavailable: ")}{oeEngineeringMessage(comparison.error)}</p>}
      {r&&first&&second&&<>
        <div className="oe-comparison-summary">
          <div><small>{oeText("Baseline")}</small><strong>{first.label}</strong><span>{r.baseline.scenario.city.name}, {r.baseline.scenario.city.country}</span><span>{oeText("Design ")}{r.baseline.scenario.designYear}{oeText(" · Waste ")}{r.baseline.city.schedule.startYear}–{r.baseline.city.schedule.endYear} · {r.baseline.scenario.projection.daysInYear}{oeText(" d/year")}</span><span>{oeText("Gas through ")}{r.baseline.gasEndYear}{oeText(" · Collection ")}{r.baseline.collectionStartYear}–{r.baseline.collectionEndYear}</span></div>
          <div><small>{oeText("Alternative")}</small><strong>{second.label}</strong><span>{r.alternative.scenario.city.name}, {r.alternative.scenario.city.country}</span><span>{oeText("Design ")}{r.alternative.scenario.designYear}{oeText(" · Waste ")}{r.alternative.city.schedule.startYear}–{r.alternative.city.schedule.endYear} · {r.alternative.scenario.projection.daysInYear}{oeText(" d/year")}</span><span>{oeText("Gas through ")}{r.alternative.gasEndYear}{oeText(" · Collection ")}{r.alternative.collectionStartYear}–{r.alternative.collectionEndYear}</span></div>
        </div>
        <h4>{oeText("Operating-period landfill waste")}</h4>
        {r.sameOperatingBasis?<><div className="oe-comparison-bars" aria-label={oeText("Comparison of total landfill waste")}>
          {[{name:first.label,value:r.baseline.metrics.totalLandfill,style:"baseline"},{name:second.label,value:r.alternative.metrics.totalLandfill,style:"alternative"}].map(x=><div key={x.style}><div className="oe-comparison-bar-label"><span>{x.name}</span><strong>{fmt(x.value)} t</strong></div><div className="oe-comparison-track"><div className={`oe-comparison-fill ${x.style}`} style={{width:`${x.value/landMax*100}%`}}/></div></div>)}
          </div><p><strong>{land?.relativePercent!=null?`${signed(land.relativePercent)}% vs. baseline`:oeText("Relative change unavailable (zero baseline).")}</strong></p></>:<p className="oe-comparison-warning">{oeText("Different operating bases: a landfill reduction percentage is not reported.")}</p>}
        <div className="oe-studio-toolbar oe-studio-comparison-toolbar"><div><label htmlFor="oe-compare-filter">{t.filter}</label><select id="oe-compare-filter" value={filter} onChange={e=>setFilter(comparisonFilter(e.target.value))}><option value="all">{t.all}</option><option value="changed">{t.changed}</option><option value="unavailable">{t.unavailable}</option></select></div><button type="button" data-oe-comparison-export onClick={download}>{t.download}</button></div>
        <p className="oe-studio-count" role="status" data-oe-comparison-count>{visibleRows.length} / {r.rows.length} · {t.comparisonCount}</p><p className="oe-library-muted">{t.exportHint}</p>{exportNotice&&<p role="status">{exportNotice}</p>}
        <div className="oe-comparison-table-wrap" role="region" tabIndex={0} aria-label={oeText("Screening results — alternative minus baseline")}><table className="oe-comparison-table"><caption>{oeText("Screening results — alternative minus baseline")}</caption><thead><tr><th scope="col">{oeText("Indicator")}</th><th scope="col">{oeText("Baseline")}</th><th scope="col">{oeText("Alternative")}</th><th scope="col">{oeText("Change")}</th></tr></thead><tbody>
          {visibleRows.map(m=><tr key={m.key} data-oe-comparison-row={m.key}><th scope="row">{oeText(m.label)}<small>{oeText(m.unit)}</small></th><td>{fmt(m.baseline)}</td><td>{fmt(m.alternative)}</td><td>{m.absolute===null?"—":<>{signed(m.absolute)} {m.unit==='%'?'pp':oeText(m.unit)}{m.relativePercent!==null&&<small>{signed(m.relativePercent)}%</small>}</>}</td></tr>)}
          {!visibleRows.length&&<tr><td colSpan={4}>{t.noRows}</td></tr>}
          <tr className="oe-studio-table-heading"><th colSpan={4} scope="row">{t.status}</th></tr>
          <tr><th scope="row">{oeText("Peak gas year")}</th><td>{r.baseline.gas?.gas.peak?.year??"—"}</td><td>{r.alternative.gas?.gas.peak?.year??"—"}</td><td>—</td></tr>
          <tr><th scope="row">{oeText("Fixed landfill fits planned intake")}</th><td>{r.baseline.capacity.capacityAdequate?oeText("Yes"):oeText("No")}</td><td>{r.alternative.capacity.capacityAdequate?oeText("Yes"):oeText("No")}</td><td>—</td></tr>
          <tr><th scope="row">{oeText("Target reserve met")}</th><td>{r.baseline.capacity.targetAdequate?oeText("Yes"):oeText("No")}</td><td>{r.alternative.capacity.targetAdequate?oeText("Yes"):oeText("No")}</td><td>—</td></tr>
        </tbody></table></div>
        <p className="oe-comparison-note">{oeText("pp = percentage points. A dash means unavailable, undefined or not comparable. A smaller climate benefit does not mean a worse waste strategy: each case uses its own no-collection counterfactual.")}</p>
        <div className="oe-comparison-warning"><strong>{oeText("Interpretation and warnings")}</strong><ul>{[...r.warnings,...r.baseline.warnings.map(w=>`Baseline: ${w}`),...r.alternative.warnings.map(w=>`Alternative: ${w}`)].map((w,i)=><li key={i}>{oeEngineeringMessage(w)}</li>)}</ul></div>
      </>}
    </>}
    <details className="oe-comparison-basis"><summary>{oeText("Common engineering assumptions")}</summary>
      <p>{oeText("Fixed rectangular Sakarya landfill: ")}{basis.geometry.baseLength} × {basis.geometry.baseWidth} m, {basis.geometry.height} m high, 1V:{basis.geometry.sideSlope}H, {fmt((basis.geometry.supportAreaFraction??0)*100)}% additional support area. Density {basis.compactedDensity} t/m³, cover {basis.coverFraction*100}% of waste volume, target reserve {basis.reserveFraction*100}%.</p>
      <p>{oeText("Manual L₀ ")}{basis.gas.methanePotential} m³/t, k {basis.gas.decayRate} yr⁻¹, methane {basis.gas.methaneFraction*100}% by volume. Gas collection {basis.gas.management.collectionFraction*100}%, cover oxidation {basis.gas.management.coverOxidationFraction*100}%, energy allocation {basis.gas.management.energyFractionOfCollected*100}%, flare destruction {basis.gas.management.flareDestructionFraction*100}%. Collection starts {basis.collectionDelayYears} years after opening and ends {basis.collectionYearsAfterClosure} years after closure. Gas projection includes {basis.gas.postClosureYears} post-closure years.</p>
      <p>{oeText("Generator ")}{fmt(basis.gas.energy.installedCapacityKW??null)} kW, electrical efficiency {basis.gas.energy.electricalEfficiency*100}%, availability {basis.gas.energy.availabilityFraction*100}%, auxiliaries {basis.gas.energy.parasiticFraction*100}%, engine methane destruction {basis.gas.energy.methaneDestructionFraction*100}%. Methane LHV {basis.gas.energy.methaneLhvMJPerM3} MJ/m³, density {basis.gas.climate.methaneDensityKgPerM3} kg/m³. GWP {basis.gas.climate.methaneGwp}; electricity displacement {basis.gas.climate.electricityDisplacementTCO2ePerMWh} tCO₂e/MWh, heat displacement {basis.gas.climate.heatDisplacementTCO2ePerMWh} tCO₂e/MWh.</p>
      <p>{oeText("These are illustrative common parameters, not saved laboratory settings or measured site values. Fleet requirements and compost facility sizing are not compared because their engineering-specific inputs are not yet stored. Not a full life-cycle assessment or a recommended final design.")}</p>
    </details>
  </section>
}
