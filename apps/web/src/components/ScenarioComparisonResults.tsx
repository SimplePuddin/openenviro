/* OE_PRESENTATION_V1: deferred rendering of the existing common-basis comparison. */
import { oeText, oeLocale, useOpenEnviroLanguage, oeEngineeringMessage } from "../i18n/languageStore"
import { useMemo } from "react"
import { compareCityScenarios } from "../../../../packages/core/src/scenarioComparison"
import type { SavedScenario } from "../../../../packages/core/src/scenarioLibrary"
import { comparisonCsv, comparisonFilter, filterComparison, studioText, type ComparisonFilter } from "../scenarioStudio"

export type ComparisonResultProps={first:SavedScenario;second:SavedScenario;filter:ComparisonFilter;setFilter:(value:ComparisonFilter)=>void;exportNotice:string;setExportNotice:(value:string)=>void}
const fmt = (value: number | null) => value === null ? "—" : value.toLocaleString(oeLocale(), { maximumFractionDigits: 2 })
const signed = (value: number) => `${value > 0 ? "+" : ""}${fmt(value)}`
export default function ScenarioComparisonResults({first,second,filter,setFilter,exportNotice,setExportNotice}:ComparisonResultProps){
  const t=studioText(useOpenEnviroLanguage())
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
  return <>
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
  </>
}
