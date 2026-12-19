/* OE_M19_M20_BATCH */
import ChartInspector from "./ChartInspector"
import { chartCopy } from "../../../../packages/core/src/chartAccessibility"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage, oeEngineeringMessage } from "../i18n/languageStore"
import { lazy, Suspense, useState, type ReactNode } from "react"
import { cityDashboardSummary, dashboardReport, type DashboardReport } from "../../../../packages/core/src/cityDashboard"
import { useCityWorkspace } from "./cityContext"
import { useDashboardReports } from "./dashboardContext"
import "./cityDashboard.css"
import { projectEntryCopy } from "../projectEntryCopy"

const fmt=(n:number|null,digits=2)=>n===null?"—":n.toLocaleString(oeLocale(),{maximumFractionDigits:digits})
const colors=["var(--oe-c-60a5fa,#60a5fa)","var(--oe-c-83dba0,#83dba0)","var(--oe-c-d6a477,#d6a477)"]
function Stat({label,value,unit}:{label:string;value:string;unit?:string}){
  useOpenEnviroLanguage();
return <div className="oe-dash-stat"><small>{oeText(label)}</small><strong>{value}</strong>{unit&&<span>{oeText(unit)}</span>}</div>}
function Panel({title,href,report,children}:{title:string;href:string;report:DashboardReport|null;children?:ReactNode}){
  useOpenEnviroLanguage();

  return <article className="oe-dash-panel"><div className="oe-dash-panel-head"><h3>{oeText(title)}</h3><a href={href}>{oeText("Open lab →")}</a></div>
    {report===null?<p role="status">{oeText("Awaiting current scenario results…")}</p>:report.status==="unavailable"?<p className="oe-dash-warning" role="status">{oeText("Unavailable: ")}{report.reason}</p>:children}
  </article>
}
function WasteTrend({summary}:{summary:ReturnType<typeof cityDashboardSummary>}){
  const language=useOpenEnviroLanguage();
  const rows=summary.annual,max=summary.totalLandfillMass||1,x=(i:number)=>72+548*i/rows.length,y=(v:number)=>164-132*(v/max)
  const line=`M${x(0)} 164 `+rows.map((r,i)=>`L${x(i+1)} ${y(r.cumulativeLandfill)}`).join(" ")
  const selected=rows.findIndex(r=>r.year===summary.designYear)+1
  return <><svg className="oe-dash-chart" viewBox="0 0 650 201" role="img" aria-label={`${chartCopy(language,"landfill")}: ${summary.startYear}–${summary.endYear}, ${fmt(summary.totalLandfillMass)} t`}>
    {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="72" x2="620" y1={y(max*f)} y2={y(max*f)} stroke="var(--oe-c-375044,#375044)" strokeDasharray="4 4"/><text x="65" y={y(max*f)+4} textAnchor="end" fontSize="10" fill="currentColor">{fmt(max*f/1e6,2)}</text></g>)}
    <path d={`${line} L620 164 Z`} fill="var(--oe-c-83dba0,#83dba0)" fillOpacity=".12"/><path d={line} fill="none" stroke="var(--oe-c-83dba0,#83dba0)" strokeWidth="2.5"/>
    {selected>0&&<g><line x1={x(selected)} x2={x(selected)} y1="27" y2="164" stroke="var(--oe-c-aabdb0,#aabdb0)" strokeDasharray="3 4"/><circle cx={x(selected)} cy={y(rows[selected-1].cumulativeLandfill)} r="4" fill="var(--oe-c-83dba0,#83dba0)"/></g>}
    <text x="72" y="16" fontSize="11" fill="currentColor">{oeText("Million tonnes")}</text><text x="72" y="182" fontSize="10" fill="currentColor">{oeText("Start ")}{summary.startYear}</text><text x="620" y="182" textAnchor="end" fontSize="10" fill="currentColor">{oeText("End ")}{summary.endYear}</text><text x="346" y="197" textAnchor="middle" fontSize="10" fill="currentColor">{oeText("Dashed marker: end of selected design year")}</text>
  </svg><ChartInspector caption={chartCopy(language,"annual")} years={rows.map(r=>r.year)} selectedYear={summary.designYear} seriesDigits={[0,2,2,2]} series={[{label:oeText("Population")+" ("+chartCopy(language,"persons")+")",values:rows.map(r=>r.population)},{label:oeText("Generated t/day"),values:rows.map(r=>r.dailyGenerated)},{label:oeText("Landfill t/year"),values:rows.map(r=>r.annualLandfill)},{label:oeText("Cumulative t"),values:rows.map(r=>r.cumulativeLandfill)}]}/><details><summary>{chartCopy(language,"annual")}</summary><div className="oe-dash-table" role="region" tabIndex={0} aria-label={chartCopy(language,"annual")}><table><caption>{chartCopy(language,"annual")}</caption><thead><tr><th scope="col">{oeText("Year")}</th><th scope="col">{oeText("Population")}</th><th scope="col">{oeText("Generated t/day")}</th><th scope="col">{oeText("Landfill t/year")}</th><th scope="col">{oeText("Cumulative t")}</th></tr></thead><tbody>{rows.map(r=><tr key={r.year}><th scope="row">{r.year}</th><td>{fmt(r.population,0)}</td><td>{fmt(r.dailyGenerated)}</td><td>{fmt(r.annualLandfill)}</td><td>{fmt(r.cumulativeLandfill)}</td></tr>)}</tbody></table></div></details></>
}
const CityImpact = lazy(() => import('./CityImpact'))
export default function CityDashboard(){
  const language=useOpenEnviroLanguage(),guide=projectEntryCopy(language)
  const [inspect,setInspect]=useState(false)

  const {state,setMode,document}=useCityWorkspace(),reports=useDashboardReports(),s=cityDashboardSummary(state)
  const fleet=dashboardReport(reports,state,"fleet"),compost=dashboardReport(reports,state,"compost"),landfill=dashboardReport(reports,state,"landfill"),gas=dashboardReport(reports,state,"gas")
  const f=fleet?.status==="ready"?fleet.metrics:null,c=compost?.status==="ready"?compost.metrics:null,l=landfill?.status==="ready"?landfill.metrics:null,g=gas?.status==="ready"?gas.metrics:null
  const ready=[f,c,l,g].filter(Boolean).length
  return <section className="calculator oe-dashboard" id="city-dashboard" aria-labelledby="oe-dashboard-title">
    <div className="oe-dash-heading"><div><p className="eyebrow">{oeText("CITY ENGINEERING DASHBOARD")}</p><h2 id="oe-dashboard-title">{s.city.name} · {s.designYear}</h2><p>{s.city.country} · {s.name} · {s.startYear}–{s.endYear}</p></div><div className="oe-dash-actions"><a href="#city-scenario">{oeText("Edit city scenario →")}</a><a href="#scenario-manager">My scenarios →</a>{state.mode==="independent"&&<button type="button" onClick={()=>setMode("connected")}>{oeText("Activate Connected City")}</button>}</div></div>
    {state.result.scenario.provenance.origin==="reference"?<p className="oe-dash-warning">{guide.legacy}</p>:Object.values(document.parameters).some(p=>p.source==='synthetic')?<p className="oe-dash-note">{guide.demo}</p>:null}
    <details><summary>{guide.source}</summary><p className="oe-dash-muted">{state.result.scenario.provenance.note||"—"}</p></details>
    {state.mode==="independent"?<p className="oe-dash-note" role="status">{oeText("Independent Labs mode. The overview below shows the committed city scenario only, not the independent lab inputs. Activate Connected City to display live engineering results.")}</p>:<p className="oe-dash-note" role="status">{oeText("Connected City · ")}{ready}{oeText("/4 engineering result panels available. Daily loads refer to design year ")}{s.designYear}{oeText("; landfill and gas totals refer to their stated periods.")}</p>}
    <details className="oe-dash-panel" onToggle={e=>{if(e.currentTarget.open)setInspect(true)}}>
      <summary id="city-impact-open" style={{minHeight:44}}>{language==='tr'?'Şehir akışlarını ve tesis yüklerini karşılaştır':language==='de'?'Stoffströme und Anlagenlasten vergleichen':'Compare city flows and facility loads'}</summary>
      {inspect&&<Suspense fallback={<p role="status">…</p>}><CityImpact /></Suspense>}
    </details>
    <div className="oe-dash-grid oe-dash-kpis"><Stat label={oeText("Projected population")} value={fmt(s.population,0)} unit={`people · ${s.designYear}`}/><Stat label={oeText("Municipal waste")} value={fmt(s.dailyGenerated)} unit={oeText("t/day")}/><Stat label={oeText("Compost feed")} value={fmt(s.dailyCompostFeed)} unit={oeText("t/day, before rejects")}/><Stat label={oeText("Planned landfill mass")} value={fmt(s.totalLandfillMass/1e6,3)} unit={`million tonnes · ${s.startYear}–${s.endYear}`}/></div>
    <div className="oe-dash-grid oe-dash-main"><article className="oe-dash-panel"><div className="oe-dash-panel-head"><h3>{oeText("Material flows")}</h3><a href={state.mode==="connected"?"#city-waste-lab":"#city-scenario"}>{oeText("Waste inputs →")}</a></div><p className="oe-dash-muted">{oeText("Mutually exclusive destinations · t/day · ")}{s.designYear}</p>
      <div className="oe-dash-bar" role="img" aria-label={s.destinations.map(d=>`${d.label}: ${fmt(d.fraction*100)} percent`).join("; ")}>{s.destinations.map((d,i)=><span key={d.key} style={{width:`${d.fraction*100}%`,background:colors[i]}}/>)}</div>
      {s.destinations.map((d,i)=><div className="oe-dash-flow" key={d.key}><span className="oe-dash-dot" style={{background:colors[i]}}/><span>{oeText(d.label)}</span><strong>{fmt(d.tonnesPerDay)}</strong><span>{fmt(d.fraction*100)}%</span></div>)}
      {s.dailyGenerated===0&&<p>{oeText("No generated waste in the selected design year.")}</p>}<p className="oe-dash-muted">{oeText("Compost rejects: ")}{fmt(s.dailyCompostReject)}{oeText(" t/day (included in landfill). Net compost pathway is not finished compost product.")}</p></article>
      <article className="oe-dash-panel"><h3>{oeText("Lifetime landfill projection")}</h3><WasteTrend summary={s}/></article></div>
    {s.warnings.map(w=><p className="oe-dash-warning" key={w}>{oeEngineeringMessage(w)}</p>)}
    {state.mode==="connected"&&<div className="oe-dash-grid oe-dash-main">
      <Panel title={oeText("Fleet network comparison")} href="#fleet-comparison" report={fleet}>{f&&<><div className="oe-dash-grid oe-dash-pair"><Stat label={oeText("HCS total vehicles")} value={fmt(f.hcsVehicles,0)}/><Stat label={oeText("SCS total vehicles")} value={fmt(f.scsVehicles,0)}/></div><p className="oe-dash-muted">{oeText("Collection and transfer vehicles · ")}{fmt(f.serviceLoad)}{oeText(" t/day service load. Alternative networks, not additive fleets.")}</p>{(!f.hcsFeasible||!f.scsFeasible)&&<p className="oe-dash-warning">{oeText("Infeasible route network: ")}{!f.hcsFeasible?"HCS ":""}{!f.scsFeasible?"SCS":""}{oeText(". Review operating inputs.")}</p>}</>}</Panel>
      <Panel title={oeText("Compost facility")} href="#compost-lab" report={compost}>{c&&<><div className="oe-dash-grid oe-dash-pair"><Stat label={oeText("Total facility area")} value={fmt(c.areaHa)} unit="ha"/><Stat label={oeText("Total windrows")} value={fmt(c.windrows,0)}/></div><p className="oe-dash-muted">{oeText("Gross modeled product: ")}{fmt(c.grossProduct)}{oeText(" t/day. Area and product reflect the current lab recipe and design; not certified compost.")}</p></>}</Panel>
      <Panel title={oeText("Landfill design")} href="#landfill-lab" report={landfill}>{l&&<><div className="oe-dash-grid oe-dash-pair"><Stat label={oeText("Total site area")} value={fmt(l.areaHa)} unit="ha"/><Stat label={oeText("Actual reserve")} value={l.reserve===null?"—":`${fmt(l.reserve*100)}%`}/><Stat label={oeText("Occupied airspace")} value={fmt(l.occupiedM3/1e6,3)} unit={oeText("million m³")}/><Stat label={oeText("Selected capacity")} value={fmt(l.capacityM3/1e6,3)} unit={oeText("million m³")}/></div><p className={l.adequate&&l.targetAdequate&&l.landAdequate!==false?"oe-dash-note":"oe-dash-warning"}>{!l.adequate?oeText("Planned intake exceeds selected capacity."):!l.targetAdequate?oeText("Capacity fits, but selected reserve target is unmet."):oeText("Capacity and reserve target satisfied.")}{l.landAdequate===false?oeText(" Land allowance exceeded."):""}</p></>}</Panel>
      <Panel title={oeText("Gas, energy and climate")} href="#gas-lab" report={gas}>{g&&<><div className="oe-dash-grid oe-dash-pair"><Stat label={oeText("Peak annual total gas")} value={fmt(g.peakGasM3/1e6,2)} unit={`million m³/year · ${g.peakYear??"no peak"}`}/><Stat label={oeText("Cumulative net electricity")} value={fmt(g.netElectricityMWh/1000)} unit="GWh"/><Stat label={oeText("Atmospheric methane")} value={fmt(g.emittedMethaneTonnes)} unit={oeText("t CH₄, cumulative")}/><Stat label={oeText("Modeled climate benefit")} value={fmt(g.climateBenefitTCO2e/1e6,3)} unit={oeText("MtCO₂e, cumulative")}/></div><p className="oe-dash-muted">{oeText("Gas simulation ")}{g.startYear}–{g.endYear}{oeText(". Climate benefit is comparative, not certified avoided emissions.")}</p>{g.plannedIntakeOnly&&<p className="oe-dash-warning">{oeText("Capacity is insufficient; gas uses planned waste intake, not a capacity-limited acceptance schedule.")}</p>}{g.warnings.map(w=><p className="oe-dash-warning" key={w}>{oeEngineeringMessage(w)}</p>)}</>}</Panel>
    </div>}
    <p className="oe-dash-muted">{oeText("Screening-level engineering. Chemistry, routes, facility design and gas operation remain editable in each lab. This dashboard is not a permit or construction design.")}</p>
  </section>
}
