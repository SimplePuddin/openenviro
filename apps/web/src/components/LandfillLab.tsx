/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useState } from "react"
import { LandfillGeometryStudio } from "./GeometryStudio"
import LiveLandfillReport from "./LiveLandfillReport"
import type { LandfillProjectionSource, WasteProjectionSnapshot } from "../../../../packages/core/src/landfillProjectionLink"
import { landfillFillHeight } from "../../../../packages/core/src/landfillScenario"
import type { calculateLandfillScenario } from "../../../../packages/core/src/landfillScenario"
import { defaultDraft, type Draft, type Mode, type useLandfillDesign } from "./useLandfillDesign"
import ExpertProvenance from "./ExpertProvenance"

type Field = [keyof Draft, string]
const fmt = (value: number | null, digits=2) => value === null || !Number.isFinite(value) ? "—" : value.toLocaleString(oeLocale(), {maximumFractionDigits:digits})
const mm = (value: number) => `${fmt(value/1e6,3)} Mm³`
const ha = (value: number) => `${fmt(value/10000,4)} ha`
const percent = (value: number | null) => value === null ? "—" : `${fmt(value*100)}%`
const colors = ["var(--oe-c-6495bf,#6495bf)", "var(--oe-c-83dba0,#83dba0)", "var(--oe-c-d6a477,#d6a477)", "var(--oe-c-a99bc8,#a99bc8)", "var(--oe-c-72b9b5,#72b9b5)", "var(--oe-c-a3ad79,#a3ad79)"]
function Stats({ items }: { items: { label:string; value:string; unit?:string }[] }) {
  useOpenEnviroLanguage();

  return <div className="lab-grid" aria-live="polite">{items.map(i=><div className="lab-stat" key={i.label}><small>{i.label}</small><h3>{i.value}</h3>{i.unit && <p>{i.unit}</p>}</div>)}</div>
}
type Scenario = ReturnType<typeof calculateLandfillScenario>
function AnnualChart({ result }: { result: Scenario }) {
  useOpenEnviroLanguage();

  const rows = result.capacity.rows, cap = result.geometry?.grossVolume ?? 0
  const scale = Math.max(result.capacity.occupiedVolume,cap, result.capacity.targetAirspace,1)
  const x = (i:number) => 62 + i/rows.length*570
  const y = (v:number) => 178-150*v/scale
  const line = `M${x(0)} ${y(0)} `+rows.map((r,i)=>`L${x(i+1)} ${y(r.cumulativeOccupiedVolume)}`).join(" ")
  return <svg viewBox="0 0 650 222" role="img" aria-label={oeText("Cumulative occupied airspace compared with selected gross capacity")} style={{width:"100%",maxWidth:760}}>
    {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="62" x2="632" y1={y(scale*f)} y2={y(scale*f)} stroke="var(--oe-c-45614f,#45614f)" strokeDasharray="3 4"/><text x="56" y={y(scale*f)+4} textAnchor="end" fill="currentColor" fontSize="10">{fmt(scale*f/1e6,2)}</text></g>)}
    <path d={`${line} L632 178 Z`} fill="var(--oe-c-83dba0,#83dba0)" fillOpacity=".12"/><path d={line} fill="none" stroke="var(--oe-c-83dba0,#83dba0)" strokeWidth="2.5"/>
    <line x1="62" x2="632" y1={y(cap)} y2={y(cap)} stroke="var(--oe-c-60a5fa,#60a5fa)" strokeWidth="2" strokeDasharray="7 4"/>
    <text x="62" y="13" fontSize="11" fill="currentColor">{oeText("Million m³")}</text><text x="62" y="196" fontSize="11" fill="currentColor">{oeText("Before opening")}</text><text x="632" y="196" fontSize="11" textAnchor="end" fill="currentColor">{result.waste.endYear}</text><text x="347" y="218" fontSize="11" textAnchor="middle" fill="currentColor">{oeText("Operating years · blue dashed line: gross capacity")}</text>
  </svg>
}
function Mound({ result, selectedYear }: { result: Scenario; selectedYear: number }) {
  useOpenEnviroLanguage();

  const g = result.geometry
  if (!g) return <p>{oeText("No mound is required for the baseline scenario.")}</p>
  const row = result.capacity.rows.find(r=>r.year===selectedYear) ?? result.capacity.rows[result.capacity.rows.length-1]
  const filled = landfillFillHeight(g,row.cumulativeOccupiedVolume), f=filled/g.height
  const setback = 560*g.setback/g.baseWidth
  const line = (fraction:number) => `M20 160 L${20+setback*fraction} ${160-132*fraction} H${580-setback*fraction} L580 160 Z`
  const scale = Math.min(560/g.baseLength,180/g.baseWidth), w=g.baseLength*scale,h=g.baseWidth*scale
  return <>
    <LandfillGeometryStudio geometry={g} filled={filled} year={row.year} occupied={row.cumulativeOccupiedVolume}/>
    <svg viewBox="0 0 600 190" style={{width:"100%",maxWidth:760}} role="img" aria-label={`Uniform fill cross section at the end of ${row.year}: ${fmt(filled)} metres`}>
      <path d={line(1)} fill="var(--oe-c-304639,#304639)" stroke="var(--oe-c-aabdb0,#aabdb0)" strokeDasharray="5 4"/>
      <path d={line(f)} fill="var(--oe-c-92714f,#92714f)" stroke="var(--oe-c-d6a477,#d6a477)"/>
      {result.lifts?.rows.filter((r,i)=>r.upperElevation<=filled && i%Math.max(1,Math.ceil((result.lifts?.count??1)/25))===0).map(r=><line key={r.lift} x1={20+setback*r.upperElevation/g.height} x2={580-setback*r.upperElevation/g.height} y1={160-132*r.upperElevation/g.height} y2={160-132*r.upperElevation/g.height} stroke="var(--oe-c-d6a477,#d6a477)" strokeOpacity=".6"/>)}
      <line x1="12" x2="588" y1="160" y2="160" stroke="var(--oe-c-aabdb0,#aabdb0)" strokeWidth="2"/><text x="300" y="18" textAnchor="middle" fontSize="12" fill="currentColor">{oeText("Height ")}{fmt(g.height)} m · 1V:{fmt(g.sideSlope)}H</text><text x="300" y="182" textAnchor="middle" fontSize="11" fill="currentColor">{oeText("Base width ")}{fmt(g.baseWidth)}{oeText(" m · schematic cross-section")}</text>
    </svg>
    <Stats items={[{label:"Occupied at selected year-end",value:mm(row.cumulativeOccupiedVolume)},{label:"Equivalent uniform fill height",value:`${fmt(filled)} m`},{label:"Capacity utilization",value:percent(row.cumulativeOccupiedVolume/g.grossVolume)},{label:"Excess demand",value:`${fmt(Math.max(0,row.cumulativeOccupiedVolume-g.grossVolume))} m³`}]}/>
    <p className="lab-description">{oeText("Uniform horizontal fill is an equivalent geometric illustration, not the actual operational filling sequence.")}</p>
    <h3>{oeText("Phase plan — top view")}</h3>
    <svg viewBox="0 0 600 220" style={{width:"100%",maxWidth:760}} role="img" aria-label={oeText("Planning divisions proportional to the actual phase footprints")}>
      <rect x={300-w/2} y={20+(180-h)/2} width={w} height={h} fill="var(--oe-c-19271e,#19271e)" stroke="var(--oe-c-aabdb0,#aabdb0)"/>
      {result.plan?.rows.map((p,i)=><g key={p.phase}><rect x={300-w/2+p.startX*scale} y={20+(180-h)/2} width={p.baseLength*scale} height={h} fill={colors[i%colors.length]} fillOpacity=".25" stroke={colors[i%colors.length]}/>{p.baseLength*scale>30&&<text x={300-w/2+(p.startX+p.endX)/2*scale} y="115" fontSize="11" textAnchor="middle" fill="currentColor">P{p.phase}</text>}</g>)}
      <rect x={300-w/2+g.setback*scale} y={20+(180-h)/2+g.setback*scale} width={g.topLength*scale} height={g.topWidth*scale} fill="none" stroke="var(--oe-c-aabdb0,#aabdb0)" strokeDasharray="4 3"/>
      <text x="300" y="214" fill="currentColor" textAnchor="middle" fontSize="11">{fmt(g.baseLength)} × {fmt(g.baseWidth)}{oeText(" m · shared exterior slopes")}</text>
    </svg>
  </>
}
export default function LandfillLab({ wasteSnapshot, design }: { wasteSnapshot: WasteProjectionSnapshot | null; design: ReturnType<typeof useLandfillDesign> }) {
  useOpenEnviroLanguage();

  const {source,setSource,referenceYear,setReferenceYear,draft,setDraft,mode,setMode,result,error,sharedProjection,basis}=design
  const [year,setYear] = useState(2050)
  function update(key:keyof Draft,value:string){setDraft(old=>({...old,[key]:value}))}
  function fields(items:Field[]){return <div className="lab-grid">{items.map(([key,label])=><div key={key}><label htmlFor={`landfill-${key}`}>{oeText(label)}</label><input id={`landfill-${key}`} type="number" step="any" value={draft[key]} onChange={e=>update(key,e.target.value)}/></div>)}</div>}
  const r=result
  const selected=r?Math.min(r.waste.endYear,Math.max(r.waste.startYear,year)):year
  return <section className="calculator" id="landfill-lab">
    <p className="eyebrow">{oeText("LAB 05")}</p><h2>{oeText("Landfill Builder")}</h2><p className="lab-description">{oeText("Project landfill intake, size an above-grade mound and test staged capacity.")}</p>
    <ExpertProvenance id="landfill" basis={basis} linked={sharedProjection!==null||source!=='manual'}/>
    <div className="lab-actions"><button type="button" data-oe-expert-reference="landfill" disabled={sharedProjection!==null} onClick={()=>{setSource("manual");setReferenceYear("");setDraft(defaultDraft(true));setMode("manual");setYear(2060);basis.select('historical',{draft:defaultDraft(true),mode:'manual',referenceYear:''})}}>{oeText("Load Sakarya 2031–2060")}</button><button type="button" disabled={sharedProjection!==null} onClick={()=>{setSource("manual");setReferenceYear("");setDraft(defaultDraft(true));setMode("automatic");setYear(2060);basis.select('historical',{draft:defaultDraft(true),mode:'automatic',referenceYear:''})}}>{oeText("Load automatic alternative")}</button></div>
    <p className="lab-description">The baseline annual waste schedule can be selected live in <a href="#gas-lab">{oeText("Gas Simulator")}</a>. Stress-test loads are not transferred.</p>
    <h3>{oeText("01 — Waste Projection")}</h3>
    {sharedProjection!==null?<div className="formula-note"><h3>Connected City — shared annual projection</h3><Stats items={[{label:"Reference year",value:String(sharedProjection.baseYear)},{label:"Reference population",value:fmt(sharedProjection.basePopulation,0)},{label:"Operating period",value:`${sharedProjection.startYear}–${sharedProjection.endYear}`},{label:"Recycling",value:percent(sharedProjection.recyclingFraction)},{label:"Composting",value:percent(sharedProjection.compostFractionOfResidual)}]}/><p>Projection fields are controlled centrally. Capacity, geometry and stress settings remain local. <a href="#city-scenario">Edit central city scenario</a>.</p></div>:<>
    <label htmlFor="landfill-source">Projection input source</label>
    <select id="landfill-source" value={source} onChange={e=>{setSource(e.target.value as LandfillProjectionSource);setReferenceYear("")}} style={{padding:"10px",background:"var(--oe-c-101914,#101914)",color:"var(--oe-c-e7eee9,#e7eee9)",border:"1px solid var(--oe-c-45614f,#45614f)",borderRadius:"6px",font:"inherit",maxWidth:"100%"}}>
      <option value="manual">Manual projection</option>
      <option value="waste-lab">Waste Lab - live reference inputs</option>
    </select>
    {source === "manual" ? fields([["baseYear","Population base year"],["population","Base population (persons)"],["wasteRate","Base waste rate (kg/person/day)"],["recycling","Recycling (% generated)"],["compost","Compost (% residual)"]]) : <div className="formula-note" aria-live="polite">
      <h3>Linked projection basis</h3>
      {wasteSnapshot === null ? <p className="error-message">Correct the Waste Lab inputs first.</p> : <Stats items={[
        {label:"Population",value:fmt(wasteSnapshot.population,0),unit:"persons"},
        {label:"Waste rate",value:fmt(wasteSnapshot.wasteRate,4),unit:"kg/person/day"},
        {label:"Recycling",value:percent(wasteSnapshot.recyclingFraction)},
        {label:"Compost share of residual",value:percent(wasteSnapshot.compostFractionOfResidual)}
      ]}/>}
      <label htmlFor="landfill-linked-year">Reference year of the Waste Lab population (required)</label>
      <input id="landfill-linked-year" type="number" min="1" max="9999" step="1" placeholder="e.g. 2025" value={referenceYear} onChange={e=>setReferenceYear(e.target.value)} />
      <p>Waste Lab does not store a population reference year. Enter and re-check the correct year whenever you change the population or reference scenario. The opening year must be at or after this reference year; no backward projection is performed.</p>
      <p>Population, waste rate and allocation fractions update live. Growth rates, years, compost rejects and design assumptions remain local to this lab. The allocation fractions are held constant across projected years.</p>
      <a href="#waste-lab">Edit Waste Lab inputs</a>
    </div>}
    {fields([["growth","Annual population growth (%)"],["startYear","Opening year"],["endYear","Last intake year"],["wasteGrowth","Annual per-person waste growth (%)"],["days","Represented days per year"],["rejects","Compost rejects (% allocated wet waste)"]])}
    </>}
    <p className="lab-description">The landfill receives direct disposal plus modeled compost rejects. The reference year identifies the linked population and waste rate, not the year of landfill opening.</p>
    <h3>{oeText("02 — Capacity Planning")}</h3>{fields([["density","Compacted waste density (t/m³)"],["cover","Cover / waste volume (%)"],["reserve","Target reserve (% occupied volume)"]])}
    <h3>{oeText("03 — Geometry & Automatic Sizing")}</h3>
    <div className="lab-actions">{(["manual","automatic"] as Mode[]).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)} style={{background:mode===m?"var(--oe-c-83dba0,#83dba0)":"var(--oe-c-101914,#101914)",color:mode===m?"var(--oe-c-101914,#101914)":"var(--oe-c-e7eee9,#e7eee9)",border:"1px solid var(--oe-c-45614f,#45614f)"}}>{m==="manual"?oeText("Manual dimensions"):oeText("Automatic sizing")}</button>)}</div>
    {mode==="manual"&&fields([["length","Base length (m)"],["width","Base width (m)"]])}
    {fields([["height","Effective fill height (m)"],["slope","External slope (H per 1V)"],["support","Additional support area (% base)"],["lift","Nominal lift thickness (m)"],["ratio","Automatic base length / width"],["increment","Automatic rounding increment (m; 0 = exact)"],["land","Available land (ha)"]])}
    <p className="lab-description">{oeText("Automatic sizing preserves the target reserve and checks land allowance. The aspect ratio and rounding settings apply to automatic alternatives, even in manual mode.")}</p>
    <h3>{oeText("04 — Phase Planning")}</h3>{fields([["phase","Operating years per phase"]])}
    <details className="formula-note"><summary>{oeText("05 — Fixed-design stress test")}</summary>{fields([["stressDensity","Actual density (t/m³)"],["stressCover","Actual cover / waste volume (%)"],["stressRejects","Actual compost rejects (%)"],["stressGrowth","Actual population growth (%)"]])}<div className="lab-actions"><button type="button" onClick={()=>setDraft(old=>({...old,stressDensity:old.density,stressCover:old.cover,stressRejects:sharedProjection?String((sharedProjection.compostRejectFraction??0)*100):old.rejects,stressGrowth:sharedProjection?String(sharedProjection.annualPopulationGrowth*100):old.growth}))}>{oeText("Match baseline")}</button><button type="button" onClick={()=>setDraft(old=>({...old,stressDensity:"0.7",stressRejects:"10",stressCover:old.cover,stressGrowth:sharedProjection?String(sharedProjection.annualPopulationGrowth*100):old.growth}))}>{oeText("Apply low-density / reject case")}</button></div><p>{oeText("Stress settings test the selected baseline mound without resizing or moving phase boundaries.")}</p></details>
    {error&&<p className="error-message" role="alert">{error}</p>}
    {r&&<>
      <div className="result" aria-live="polite"><small>{oeText("Lifetime landfill mass · ")}{r.waste.startYear}–{r.waste.endYear}</small><h2>{fmt(r.waste.totalLandfillMass)}{oeText(" tonnes")}</h2><p>{r.capacity.capacityAdequate?(r.capacity.targetAdequate?oeText("Capacity and reserve target satisfied."):oeText("Capacity sufficient; reserve below target.")):oeText("Insufficient selected airspace.")}</p></div>
      <Stats items={[{label:"Opening year intake",value:fmt(r.waste.rows[0].dailyLandfill),unit:"t/day"},{label:"Final year intake",value:fmt(r.waste.rows[r.waste.rows.length-1].dailyLandfill),unit:"t/day"},{label:"Compacted waste",value:mm(r.capacity.wasteVolume)},{label:"Cover soil",value:mm(r.capacity.coverVolume)},{label:"Occupied airspace",value:mm(r.capacity.occupiedVolume)},{label:"Design target",value:mm(r.capacity.targetAirspace)},{label:"Selected gross capacity",value:mm(r.geometry?.grossVolume??0)},{label:"Actual reserve",value:percent(r.capacity.actualReserveFraction)},{label:"Total site area",value:ha(r.totalSiteArea)},{label:"Land allowance",value:r.siteAreaAdequate?"Within allowance":"Exceeded"}]}/>
      <h3>{oeText("Cumulative airspace")}</h3><AnnualChart result={r}/>
      <details className="formula-note"><summary>{oeText("Annual waste and airspace table (")}{r.waste.designYears}{oeText(" years)")}</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr>{["Year","Population","Generated (t/yr)","Landfill (t/yr)","Occupied (m³/yr)","Cumulative (m³)"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{r.waste.rows.map((w,i)=><tr key={w.year}><td>{w.year}</td><td>{fmt(w.population,0)}</td><td>{fmt(w.annualGenerated)}</td><td>{fmt(w.annualLandfill)}</td><td>{fmt(r.capacity.rows[i].occupiedVolume)}</td><td>{fmt(r.capacity.rows[i].cumulativeOccupiedVolume)}</td></tr>)}</tbody></table></div></details>
      {r.geometry&&<><h3>{oeText("Selected mound and fill progression")}</h3><Stats items={[{label:"Base dimensions",value:`${fmt(r.geometry.baseLength)} × ${fmt(r.geometry.baseWidth)} m`},{label:"Top dimensions",value:`${fmt(r.geometry.topLength)} × ${fmt(r.geometry.topWidth)} m`},{label:"Base footprint",value:ha(r.geometry.baseArea)},{label:"Support area",value:ha(r.geometry.supportArea)},{label:"Nominal lifts",value:fmt(r.lifts?.count??null,0)}]}/><label htmlFor="landfill-fill-year">{oeText("Fill at end of ")}{selected}</label><input id="landfill-fill-year" type="range" min={r.waste.startYear} max={r.waste.endYear} step="1" value={selected} onChange={e=>setYear(Number(e.target.value))}/><Mound result={r} selectedYear={selected}/></>}
      {r.lifts&&<details className="formula-note"><summary>{oeText("Individual lift capacities")}</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Lift")}</th><th>{oeText("Elevation (m)")}</th><th>{oeText("Volume (m³)")}</th><th>{oeText("Cumulative (m³)")}</th></tr></thead><tbody>{r.lifts.rows.map(l=><tr key={l.lift}><td>{l.lift}</td><td>{fmt(l.lowerElevation)}–{fmt(l.upperElevation)}</td><td>{fmt(l.volume)}</td><td>{fmt(l.cumulativeVolume)}</td></tr>)}</tbody></table></div></details>}
      <h3>{oeText("Automatic sizing alternatives")}</h3><p className="lab-description">{oeText("Fixed-height geometric alternatives only; not verified slope-stability designs.")}</p><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Height (m)")}</th><th>{oeText("Base (m)")}</th><th>{oeText("Capacity")}</th><th>{oeText("Site area")}</th><th>{oeText("Fits land?")}</th></tr></thead><tbody>{r.alternatives.rows.map(a=><tr key={a.height}><td>{fmt(a.height)}</td><td>{a.geometry?`${fmt(a.geometry.baseLength)} × ${fmt(a.geometry.baseWidth)}`:oeText("No mound")}</td><td>{mm(a.grossVolume)}</td><td>{ha(a.totalSiteArea)}</td><td>{a.siteAreaAdequate?oeText("Yes"):oeText("No")}</td></tr>)}</tbody></table></div>
      <h3>{oeText("Capacity-balanced phases")}</h3>{r.plan?<div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Years")}</th><th>{oeText("Required")}</th><th>{oeText("Allocated")}</th><th>{oeText("End x (m)")}</th><th>{oeText("Footprint")}</th><th>{oeText("Reserve")}</th></tr></thead><tbody>{r.plan.rows.map(p=><tr key={p.phase}><td>{p.startYear}–{p.endYear}</td><td>{mm(p.requiredVolume)}</td><td>{mm(p.designVolume)}</td><td>{fmt(p.endX)}</td><td>{ha(p.baseArea)}</td><td>{percent(p.reserveFraction)}</td></tr>)}</tbody></table></div>:<p>{oeText("No baseline mound or phases required.")}</p>}
      <h3>{oeText("Fixed-design stress results")}</h3><Stats items={[{label:"Stress occupied airspace",value:mm(r.stressCapacity.occupiedVolume)},{label:"Remaining airspace",value:mm(r.stressCapacity.occupiedAirspaceMargin??0)},{label:"Overall stress reserve",value:percent(r.stressCapacity.actualReserveFraction)},{label:"Phase capacity",value:r.stress?(r.stress.capacityAdequate?"Sufficient":"Shortfall"):r.stressCapacity.capacityAdequate?"No demand":"No site allocated"}]}/>
      {r.stress&&<><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Years")}</th><th>{oeText("Stress demand")}</th><th>{oeText("Capacity")}</th><th>{oeText("Reserve")}</th><th>{oeText("First shortfall year")}</th></tr></thead><tbody>{r.stress.rows.map(p=><tr key={p.phase}><td>{p.startYear}–{p.endYear}</td><td>{mm(p.requiredVolume)}</td><td>{mm(p.designVolume)}</td><td>{percent(p.reserveFraction)}</td><td>{p.firstShortfallYear??"—"}</td></tr>)}</tbody></table></div><p className={r.stress.capacityAdequate?"balance-ok":"error-message"}>{r.stress.capacityAdequate?oeText("All phases fit the stress scenario."):`First phase capacity shortfall: ${r.stress.firstShortfallYear}.`}</p>{!r.stress.targetAdequate&&<p>{oeText("At least one phase falls below the requested reserve.")}</p>}</>}
      {r.stress&&r.stress.aggregateCapacityAdequate&&!r.stress.capacityAdequate&&<p className="error-message">{oeText("Overall capacity fits, but a dedicated phase is inadequate.")}</p>}
    </>}
    <LiveLandfillReport record={design.record}/>
    <div className="formula-note"><h3>{oeText("Model assumptions")}</h3><p>{oeText("Waste and cover consume gross airspace; reserve does not. Rectangular mound with equal exterior slopes, no permanent internal phase walls. No settlement credit, liner or final-cap displacement, geotechnical checks, or permitting assessment. Temporary slopes and construction sequencing require separate engineering design.")}</p></div>
  </section>
}
