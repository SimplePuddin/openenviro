import { useState } from "react"
import { resolveLandfillProjectionBasis } from "../../../../packages/core/src/landfillProjectionLink"
import type { LandfillProjectionSource, WasteProjectionSnapshot } from "../../../../packages/core/src/landfillProjectionLink"
import { calculateLandfillScenario, landfillFillHeight, sakaryaLandfillScenario } from "../../../../packages/core/src/landfillScenario"
import type { LandfillScenarioInput } from "../../../../packages/core/src/landfillScenario"

type Mode = LandfillScenarioInput["sizingMode"]
function defaultDraft() {
  const i = sakaryaLandfillScenario()
  const p = i.projection, g = i.geometry, s = i.stress
  return {
    baseYear: String(p.baseYear), population: String(p.basePopulation), growth: String(p.annualPopulationGrowth*100),
    startYear: String(p.startYear), endYear: String(p.endYear), wasteRate: String(p.baseWasteRate), wasteGrowth: "0",
    recycling: String(p.recyclingFraction*100), compost: String(p.compostFractionOfResidual*100), rejects: "0", days: "365",
    density: String(i.compactedDensity), cover: String(i.coverFraction*100), reserve: String(i.reserveFraction*100),
    length: String(g.baseLength), width: String(g.baseWidth), height: String(g.height), slope: String(g.sideSlope),
    support: String((g.supportAreaFraction??0)*100), ratio: String(i.aspectRatio), increment: String(i.dimensionIncrement),
    land: String((i.maxSiteArea??0)/10000), lift: String(i.liftHeight), phase: String(i.yearsPerPhase),
    stressDensity: String(s.compactedDensity), stressCover: String(s.coverFraction*100),
    stressRejects: String(s.compostRejectFraction*100), stressGrowth: String(s.annualPopulationGrowth*100)
  }
}
type Draft = ReturnType<typeof defaultDraft>
type Field = [keyof Draft, string]
function numeric(d: Draft, key: keyof Draft) {
  const raw = d[key], value = Number(raw)
  if (!raw.trim() || !Number.isFinite(value)) throw new RangeError(`Enter a finite value for ${key}.`)
  return value
}
function inputFromDraft(d: Draft, mode: Mode, source: LandfillProjectionSource, snapshot: WasteProjectionSnapshot | null, referenceYear: string): LandfillScenarioInput {
  const basis = resolveLandfillProjectionBasis(source, d, snapshot, referenceYear)
  const n = (key: keyof Draft) => numeric(d,key)
  const pct = (key: keyof Draft) => n(key)/100
  const startYear = n("startYear"), endYear = n("endYear")
  if (endYear-startYear+1 > 200) throw new RangeError("The interactive lab supports up to 200 operating years.")
  return {
    projection: { ...basis, annualPopulationGrowth: pct("growth"), startYear, endYear,
      annualWasteRateGrowth: pct("wasteGrowth"), compostRejectFraction: pct("rejects"), daysInYear: n("days") },
    compactedDensity: n("density"), coverFraction: pct("cover"), reserveFraction: pct("reserve"),
    geometry: { baseLength: mode === "manual" ? n("length") : 1, baseWidth: mode === "manual" ? n("width") : 1,
      height: n("height"), sideSlope: n("slope"), supportAreaFraction: pct("support") },
    sizingMode: mode, aspectRatio: n("ratio"), dimensionIncrement: n("increment"), maxSiteArea: n("land")*10000,
    liftHeight: n("lift"), yearsPerPhase: n("phase"),
    stress: { compactedDensity: n("stressDensity"), coverFraction: pct("stressCover"), compostRejectFraction: pct("stressRejects"), annualPopulationGrowth: pct("stressGrowth") }
  }
}
const fmt = (value: number | null, digits=2) => value === null || !Number.isFinite(value) ? "—" : value.toLocaleString("en-US", {maximumFractionDigits:digits})
const mm = (value: number) => `${fmt(value/1e6,3)} Mm³`
const ha = (value: number) => `${fmt(value/10000,4)} ha`
const percent = (value: number | null) => value === null ? "—" : `${fmt(value*100)}%`
const colors = ["#6495bf", "#83dba0", "#d6a477", "#a99bc8", "#72b9b5", "#a3ad79"]
function Stats({ items }: { items: { label:string; value:string; unit?:string }[] }) {
  return <div className="lab-grid" aria-live="polite">{items.map(i=><div className="lab-stat" key={i.label}><small>{i.label}</small><h3>{i.value}</h3>{i.unit && <p>{i.unit}</p>}</div>)}</div>
}
type Scenario = ReturnType<typeof calculateLandfillScenario>
function AnnualChart({ result }: { result: Scenario }) {
  const rows = result.capacity.rows, cap = result.geometry?.grossVolume ?? 0
  const scale = Math.max(result.capacity.occupiedVolume,cap, result.capacity.targetAirspace,1)
  const x = (i:number) => 62 + i/rows.length*570
  const y = (v:number) => 178-150*v/scale
  const line = `M${x(0)} ${y(0)} `+rows.map((r,i)=>`L${x(i+1)} ${y(r.cumulativeOccupiedVolume)}`).join(" ")
  return <svg viewBox="0 0 650 222" role="img" aria-label="Cumulative occupied airspace compared with selected gross capacity" style={{width:"100%",maxWidth:760}}>
    {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="62" x2="632" y1={y(scale*f)} y2={y(scale*f)} stroke="#45614f" strokeDasharray="3 4"/><text x="56" y={y(scale*f)+4} textAnchor="end" fill="currentColor" fontSize="10">{fmt(scale*f/1e6,2)}</text></g>)}
    <path d={`${line} L632 178 Z`} fill="#83dba0" fillOpacity=".12"/><path d={line} fill="none" stroke="#83dba0" strokeWidth="2.5"/>
    <line x1="62" x2="632" y1={y(cap)} y2={y(cap)} stroke="#60a5fa" strokeWidth="2" strokeDasharray="7 4"/>
    <text x="62" y="13" fontSize="11" fill="currentColor">Million m³</text><text x="62" y="196" fontSize="11" fill="currentColor">Before opening</text><text x="632" y="196" fontSize="11" textAnchor="end" fill="currentColor">{result.waste.endYear}</text><text x="347" y="218" fontSize="11" textAnchor="middle" fill="currentColor">Operating years · blue dashed line: gross capacity</text>
  </svg>
}
function Mound({ result, selectedYear }: { result: Scenario; selectedYear: number }) {
  const g = result.geometry
  if (!g) return <p>No mound is required for the baseline scenario.</p>
  const row = result.capacity.rows.find(r=>r.year===selectedYear) ?? result.capacity.rows[result.capacity.rows.length-1]
  const filled = landfillFillHeight(g,row.cumulativeOccupiedVolume), f=filled/g.height
  const setback = 560*g.setback/g.baseWidth
  const line = (fraction:number) => `M20 160 L${20+setback*fraction} ${160-132*fraction} H${580-setback*fraction} L580 160 Z`
  const scale = Math.min(560/g.baseLength,180/g.baseWidth), w=g.baseLength*scale,h=g.baseWidth*scale
  return <>
    <svg viewBox="0 0 600 190" style={{width:"100%",maxWidth:760}} role="img" aria-label={`Uniform fill cross section at the end of ${row.year}: ${fmt(filled)} metres`}>
      <path d={line(1)} fill="#304639" stroke="#aabdb0" strokeDasharray="5 4"/>
      <path d={line(f)} fill="#92714f" stroke="#d6a477"/>
      {result.lifts?.rows.filter((r,i)=>r.upperElevation<=filled && i%Math.max(1,Math.ceil((result.lifts?.count??1)/25))===0).map(r=><line key={r.lift} x1={20+setback*r.upperElevation/g.height} x2={580-setback*r.upperElevation/g.height} y1={160-132*r.upperElevation/g.height} y2={160-132*r.upperElevation/g.height} stroke="#d6a477" strokeOpacity=".6"/>)}
      <line x1="12" x2="588" y1="160" y2="160" stroke="#aabdb0" strokeWidth="2"/><text x="300" y="18" textAnchor="middle" fontSize="12" fill="currentColor">Height {fmt(g.height)} m · 1V:{fmt(g.sideSlope)}H</text><text x="300" y="182" textAnchor="middle" fontSize="11" fill="currentColor">Base width {fmt(g.baseWidth)} m · schematic cross-section</text>
    </svg>
    <Stats items={[{label:"Occupied at selected year-end",value:mm(row.cumulativeOccupiedVolume)},{label:"Equivalent uniform fill height",value:`${fmt(filled)} m`},{label:"Capacity utilization",value:percent(row.cumulativeOccupiedVolume/g.grossVolume)},{label:"Excess demand",value:`${fmt(Math.max(0,row.cumulativeOccupiedVolume-g.grossVolume))} m³`}]}/>
    <p className="lab-description">Uniform horizontal fill is an equivalent geometric illustration, not the actual operational filling sequence.</p>
    <h3>Phase plan — top view</h3>
    <svg viewBox="0 0 600 220" style={{width:"100%",maxWidth:760}} role="img" aria-label="Planning divisions proportional to the actual phase footprints">
      <rect x={300-w/2} y={20+(180-h)/2} width={w} height={h} fill="#19271e" stroke="#aabdb0"/>
      {result.plan?.rows.map((p,i)=><g key={p.phase}><rect x={300-w/2+p.startX*scale} y={20+(180-h)/2} width={p.baseLength*scale} height={h} fill={colors[i%colors.length]} fillOpacity=".25" stroke={colors[i%colors.length]}/>{p.baseLength*scale>30&&<text x={300-w/2+(p.startX+p.endX)/2*scale} y="115" fontSize="11" textAnchor="middle" fill="currentColor">P{p.phase}</text>}</g>)}
      <rect x={300-w/2+g.setback*scale} y={20+(180-h)/2+g.setback*scale} width={g.topLength*scale} height={g.topWidth*scale} fill="none" stroke="#aabdb0" strokeDasharray="4 3"/>
      <text x="300" y="214" fill="currentColor" textAnchor="middle" fontSize="11">{fmt(g.baseLength)} × {fmt(g.baseWidth)} m · shared exterior slopes</text>
    </svg>
  </>
}
export default function LandfillLab({ wasteSnapshot }: { wasteSnapshot: WasteProjectionSnapshot | null }) {
  const [source,setSource] = useState<LandfillProjectionSource>("manual")
  const [referenceYear,setReferenceYear] = useState("")
  const [draft,setDraft] = useState(defaultDraft)
  const [mode,setMode] = useState<Mode>("manual")
  const [year,setYear] = useState(2060)
  function update(key:keyof Draft,value:string){setDraft(old=>({...old,[key]:value}))}
  function fields(items:Field[]){return <div className="lab-grid">{items.map(([key,label])=><div key={key}><label htmlFor={`landfill-${key}`}>{label}</label><input id={`landfill-${key}`} type="number" step="any" value={draft[key]} onChange={e=>update(key,e.target.value)}/></div>)}</div>}
  let result:Scenario|null=null, error=""
  try {result=calculateLandfillScenario(inputFromDraft(draft,mode,source,wasteSnapshot,referenceYear))} catch(e){error=e instanceof Error?e.message:"Invalid landfill scenario."}
  const r=result
  const selected=r?Math.min(r.waste.endYear,Math.max(r.waste.startYear,year)):year
  return <section className="calculator" id="landfill-lab">
    <p className="eyebrow">LAB 05</p><h2>Landfill Builder</h2><p className="lab-description">Project landfill intake, size an above-grade mound and test staged capacity.</p>
    <div className="lab-actions"><button type="button" onClick={()=>{setSource("manual");setReferenceYear("");setDraft(defaultDraft());setMode("manual");setYear(2060)}}>Load Sakarya 2031–2060</button><button type="button" onClick={()=>{setSource("manual");setReferenceYear("");setDraft(defaultDraft());setMode("automatic");setYear(2060)}}>Load automatic alternative</button></div>
    <h3>01 — Waste Projection</h3>
    <label htmlFor="landfill-source">Projection input source</label>
    <select id="landfill-source" value={source} onChange={e=>{setSource(e.target.value as LandfillProjectionSource);setReferenceYear("")}} style={{padding:"10px",background:"#101914",color:"#e7eee9",border:"1px solid #45614f",borderRadius:"6px",font:"inherit",maxWidth:"100%"}}>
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
    <p className="lab-description">The landfill receives direct disposal plus modeled compost rejects. The reference year identifies the linked population and waste rate, not the year of landfill opening.</p>
    <h3>02 — Capacity Planning</h3>{fields([["density","Compacted waste density (t/m³)"],["cover","Cover / waste volume (%)"],["reserve","Target reserve (% occupied volume)"]])}
    <h3>03 — Geometry &amp; Automatic Sizing</h3>
    <div className="lab-actions">{(["manual","automatic"] as Mode[]).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)} style={{background:mode===m?"#83dba0":"#101914",color:mode===m?"#101914":"#e7eee9",border:"1px solid #45614f"}}>{m==="manual"?"Manual dimensions":"Automatic sizing"}</button>)}</div>
    {mode==="manual"&&fields([["length","Base length (m)"],["width","Base width (m)"]])}
    {fields([["height","Effective fill height (m)"],["slope","External slope (H per 1V)"],["support","Additional support area (% base)"],["lift","Nominal lift thickness (m)"],["ratio","Automatic base length / width"],["increment","Automatic rounding increment (m; 0 = exact)"],["land","Available land (ha)"]])}
    <p className="lab-description">Automatic sizing preserves the target reserve and checks land allowance. The aspect ratio and rounding settings apply to automatic alternatives, even in manual mode.</p>
    <h3>04 — Phase Planning</h3>{fields([["phase","Operating years per phase"]])}
    <details className="formula-note"><summary>05 — Fixed-design stress test</summary>{fields([["stressDensity","Actual density (t/m³)"],["stressCover","Actual cover / waste volume (%)"],["stressRejects","Actual compost rejects (%)"],["stressGrowth","Actual population growth (%)"]])}<div className="lab-actions"><button type="button" onClick={()=>setDraft(old=>({...old,stressDensity:old.density,stressCover:old.cover,stressRejects:old.rejects,stressGrowth:old.growth}))}>Match baseline</button><button type="button" onClick={()=>setDraft(old=>({...old,stressDensity:"0.7",stressRejects:"10",stressCover:old.cover,stressGrowth:old.growth}))}>Apply low-density / reject case</button></div><p>Stress settings test the selected baseline mound without resizing or moving phase boundaries.</p></details>
    {error&&<p className="error-message" role="alert">{error}</p>}
    {r&&<>
      <div className="result" aria-live="polite"><small>Lifetime landfill mass · {r.waste.startYear}–{r.waste.endYear}</small><h2>{fmt(r.waste.totalLandfillMass)} tonnes</h2><p>{r.capacity.capacityAdequate?(r.capacity.targetAdequate?"Capacity and reserve target satisfied.":"Capacity sufficient; reserve below target."):"Insufficient selected airspace."}</p></div>
      <Stats items={[{label:"Opening year intake",value:fmt(r.waste.rows[0].dailyLandfill),unit:"t/day"},{label:"Final year intake",value:fmt(r.waste.rows[r.waste.rows.length-1].dailyLandfill),unit:"t/day"},{label:"Compacted waste",value:mm(r.capacity.wasteVolume)},{label:"Cover soil",value:mm(r.capacity.coverVolume)},{label:"Occupied airspace",value:mm(r.capacity.occupiedVolume)},{label:"Design target",value:mm(r.capacity.targetAirspace)},{label:"Selected gross capacity",value:mm(r.geometry?.grossVolume??0)},{label:"Actual reserve",value:percent(r.capacity.actualReserveFraction)},{label:"Total site area",value:ha(r.totalSiteArea)},{label:"Land allowance",value:r.siteAreaAdequate?"Within allowance":"Exceeded"}]}/>
      <h3>Cumulative airspace</h3><AnnualChart result={r}/>
      <details className="formula-note"><summary>Annual waste and airspace table ({r.waste.designYears} years)</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr>{["Year","Population","Generated (t/yr)","Landfill (t/yr)","Occupied (m³/yr)","Cumulative (m³)"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{r.waste.rows.map((w,i)=><tr key={w.year}><td>{w.year}</td><td>{fmt(w.population,0)}</td><td>{fmt(w.annualGenerated)}</td><td>{fmt(w.annualLandfill)}</td><td>{fmt(r.capacity.rows[i].occupiedVolume)}</td><td>{fmt(r.capacity.rows[i].cumulativeOccupiedVolume)}</td></tr>)}</tbody></table></div></details>
      {r.geometry&&<><h3>Selected mound and fill progression</h3><Stats items={[{label:"Base dimensions",value:`${fmt(r.geometry.baseLength)} × ${fmt(r.geometry.baseWidth)} m`},{label:"Top dimensions",value:`${fmt(r.geometry.topLength)} × ${fmt(r.geometry.topWidth)} m`},{label:"Base footprint",value:ha(r.geometry.baseArea)},{label:"Support area",value:ha(r.geometry.supportArea)},{label:"Nominal lifts",value:fmt(r.lifts?.count??null,0)}]}/><label htmlFor="landfill-fill-year">Fill at end of {selected}</label><input id="landfill-fill-year" type="range" min={r.waste.startYear} max={r.waste.endYear} step="1" value={selected} onChange={e=>setYear(Number(e.target.value))}/><Mound result={r} selectedYear={selected}/></>}
      {r.lifts&&<details className="formula-note"><summary>Individual lift capacities</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>Lift</th><th>Elevation (m)</th><th>Volume (m³)</th><th>Cumulative (m³)</th></tr></thead><tbody>{r.lifts.rows.map(l=><tr key={l.lift}><td>{l.lift}</td><td>{fmt(l.lowerElevation)}–{fmt(l.upperElevation)}</td><td>{fmt(l.volume)}</td><td>{fmt(l.cumulativeVolume)}</td></tr>)}</tbody></table></div></details>}
      <h3>Automatic sizing alternatives</h3><p className="lab-description">Fixed-height geometric alternatives only; not verified slope-stability designs.</p><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>Height (m)</th><th>Base (m)</th><th>Capacity</th><th>Site area</th><th>Fits land?</th></tr></thead><tbody>{r.alternatives.rows.map(a=><tr key={a.height}><td>{fmt(a.height)}</td><td>{a.geometry?`${fmt(a.geometry.baseLength)} × ${fmt(a.geometry.baseWidth)}`:"No mound"}</td><td>{mm(a.grossVolume)}</td><td>{ha(a.totalSiteArea)}</td><td>{a.siteAreaAdequate?"Yes":"No"}</td></tr>)}</tbody></table></div>
      <h3>Capacity-balanced phases</h3>{r.plan?<div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>Years</th><th>Required</th><th>Allocated</th><th>End x (m)</th><th>Footprint</th><th>Reserve</th></tr></thead><tbody>{r.plan.rows.map(p=><tr key={p.phase}><td>{p.startYear}–{p.endYear}</td><td>{mm(p.requiredVolume)}</td><td>{mm(p.designVolume)}</td><td>{fmt(p.endX)}</td><td>{ha(p.baseArea)}</td><td>{percent(p.reserveFraction)}</td></tr>)}</tbody></table></div>:<p>No baseline mound or phases required.</p>}
      <h3>Fixed-design stress results</h3><Stats items={[{label:"Stress occupied airspace",value:mm(r.stressCapacity.occupiedVolume)},{label:"Remaining airspace",value:mm(r.stressCapacity.occupiedAirspaceMargin??0)},{label:"Overall stress reserve",value:percent(r.stressCapacity.actualReserveFraction)},{label:"Phase capacity",value:r.stress?(r.stress.capacityAdequate?"Sufficient":"Shortfall"):r.stressCapacity.capacityAdequate?"No demand":"No site allocated"}]}/>
      {r.stress&&<><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>Years</th><th>Stress demand</th><th>Capacity</th><th>Reserve</th><th>First shortfall year</th></tr></thead><tbody>{r.stress.rows.map(p=><tr key={p.phase}><td>{p.startYear}–{p.endYear}</td><td>{mm(p.requiredVolume)}</td><td>{mm(p.designVolume)}</td><td>{percent(p.reserveFraction)}</td><td>{p.firstShortfallYear??"—"}</td></tr>)}</tbody></table></div><p className={r.stress.capacityAdequate?"balance-ok":"error-message"}>{r.stress.capacityAdequate?"All phases fit the stress scenario.":`First phase capacity shortfall: ${r.stress.firstShortfallYear}.`}</p>{!r.stress.targetAdequate&&<p>At least one phase falls below the requested reserve.</p>}</>}
      {r.stress&&r.stress.aggregateCapacityAdequate&&!r.stress.capacityAdequate&&<p className="error-message">Overall capacity fits, but a dedicated phase is inadequate.</p>}
    </>}
    <div className="formula-note"><h3>Model assumptions</h3><p>Waste and cover consume gross airspace; reserve does not. Rectangular mound with equal exterior slopes, no permanent internal phase walls. No settlement credit, liner or final-cap displacement, geotechnical checks, or permitting assessment. Temporary slopes and construction sequencing require separate engineering design.</p></div>
  </section>
}
