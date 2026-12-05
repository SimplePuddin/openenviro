import { useMemo, useState } from "react"
import { compareCityScenarios, comparisonBasis } from "../../../../packages/core/src/scenarioComparison"
import type { SavedScenario } from "../../../../packages/core/src/scenarioLibrary"
import "./scenarioComparison.css"

type Props = { records: readonly SavedScenario[] }
const fmt = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 2 })
const signed = (value: number) => `${value > 0 ? "+" : ""}${fmt(value)}`
const basis = comparisonBasis()
export default function ScenarioComparison({ records }: Props) {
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
  const land = r?.rows.find(m=>m.key==='totalLandfill')
  const landMax = r ? Math.max(r.baseline.metrics.totalLandfill,r.alternative.metrics.totalLandfill,1) : 1
  return <section className="oe-scenario-compare" id="scenario-comparison" aria-labelledby="oe-comparison-title">
    <p className="eyebrow">DECISION SUPPORT / COMMON BASIS V1</p>
    <h3 id="oe-comparison-title">Compare saved scenarios</h3>
    <p>Compare two saved city inputs without changing the active workspace. Both are recalculated with the same fixed reference engineering assumptions, not the current lab settings.</p>
    {records.length<2?<p className="oe-comparison-note">Save at least two scenarios in My Scenarios to start a comparison.</p>:<>
      <div className="oe-comparison-selects">
        <div><label htmlFor="oe-compare-a">Baseline</label><select id="oe-compare-a" value={first?.id??""} onChange={e=>setFirstId(e.target.value)}>{records.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
        <div><label htmlFor="oe-compare-b">Alternative</label><select id="oe-compare-b" value={second?.id??""} onChange={e=>setSecondId(e.target.value)}>{records.filter(x=>x.id!==first?.id).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      </div>
      <button type="button" onClick={()=>{if(first&&second){setFirstId(second.id);setSecondId(first.id)}}}>Swap baseline and alternative</button>
      {comparison.error&&<p className="oe-comparison-warning" role="alert">Comparison unavailable: {comparison.error}</p>}
      {r&&first&&second&&<>
        <div className="oe-comparison-summary">
          <div><small>Baseline</small><strong>{first.label}</strong><span>{r.baseline.scenario.city.name}, {r.baseline.scenario.city.country}</span><span>Design {r.baseline.scenario.designYear} · Waste {r.baseline.city.schedule.startYear}–{r.baseline.city.schedule.endYear} · {r.baseline.scenario.projection.daysInYear} d/year</span><span>Gas through {r.baseline.gasEndYear} · Collection {r.baseline.collectionStartYear}–{r.baseline.collectionEndYear}</span></div>
          <div><small>Alternative</small><strong>{second.label}</strong><span>{r.alternative.scenario.city.name}, {r.alternative.scenario.city.country}</span><span>Design {r.alternative.scenario.designYear} · Waste {r.alternative.city.schedule.startYear}–{r.alternative.city.schedule.endYear} · {r.alternative.scenario.projection.daysInYear} d/year</span><span>Gas through {r.alternative.gasEndYear} · Collection {r.alternative.collectionStartYear}–{r.alternative.collectionEndYear}</span></div>
        </div>
        <h4>Operating-period landfill waste</h4>
        {r.sameOperatingBasis?<><div className="oe-comparison-bars" aria-label="Comparison of total landfill waste">
          {[{name:first.label,value:r.baseline.metrics.totalLandfill,style:"baseline"},{name:second.label,value:r.alternative.metrics.totalLandfill,style:"alternative"}].map(x=><div key={x.style}><div className="oe-comparison-bar-label"><span>{x.name}</span><strong>{fmt(x.value)} t</strong></div><div className="oe-comparison-track"><div className={`oe-comparison-fill ${x.style}`} style={{width:`${x.value/landMax*100}%`}}/></div></div>)}
          </div><p><strong>{land?.relativePercent!=null?`${signed(land.relativePercent)}% vs. baseline`:"Relative change unavailable (zero baseline)."}</strong></p></>:<p className="oe-comparison-warning">Different operating bases: a landfill reduction percentage is not reported.</p>}
        <div className="oe-comparison-table-wrap"><table className="oe-comparison-table"><caption>Screening results — alternative minus baseline</caption><thead><tr><th scope="col">Indicator</th><th scope="col">Baseline</th><th scope="col">Alternative</th><th scope="col">Change</th></tr></thead><tbody>
          {r.rows.map(m=><tr key={m.key}><th scope="row">{m.label}<small>{m.unit}</small></th><td>{fmt(m.baseline)}</td><td>{fmt(m.alternative)}</td><td>{m.absolute===null?"—":<>{signed(m.absolute)} {m.unit==='%'?'pp':m.unit}{m.relativePercent!==null&&<small>{signed(m.relativePercent)}%</small>}</>}</td></tr>)}
          <tr><th scope="row">Peak gas year</th><td>{r.baseline.gas?.gas.peak?.year??"—"}</td><td>{r.alternative.gas?.gas.peak?.year??"—"}</td><td>—</td></tr>
          <tr><th scope="row">Fixed landfill fits planned intake</th><td>{r.baseline.capacity.capacityAdequate?"Yes":"No"}</td><td>{r.alternative.capacity.capacityAdequate?"Yes":"No"}</td><td>—</td></tr>
          <tr><th scope="row">Target reserve met</th><td>{r.baseline.capacity.targetAdequate?"Yes":"No"}</td><td>{r.alternative.capacity.targetAdequate?"Yes":"No"}</td><td>—</td></tr>
        </tbody></table></div>
        <p className="oe-comparison-note">pp = percentage points. A dash means unavailable, undefined or not comparable. A smaller climate benefit does not mean a worse waste strategy: each case uses its own no-collection counterfactual.</p>
        <div className="oe-comparison-warning"><strong>Interpretation and warnings</strong><ul>{[...r.warnings,...r.baseline.warnings.map(w=>`Baseline: ${w}`),...r.alternative.warnings.map(w=>`Alternative: ${w}`)].map((w,i)=><li key={i}>{w}</li>)}</ul></div>
      </>}
    </>}
    <details className="oe-comparison-basis"><summary>Common engineering assumptions</summary>
      <p>Fixed rectangular Sakarya landfill: {basis.geometry.baseLength} × {basis.geometry.baseWidth} m, {basis.geometry.height} m high, 1V:{basis.geometry.sideSlope}H, {fmt((basis.geometry.supportAreaFraction??0)*100)}% additional support area. Density {basis.compactedDensity} t/m³, cover {basis.coverFraction*100}% of waste volume, target reserve {basis.reserveFraction*100}%.</p>
      <p>Manual L₀ {basis.gas.methanePotential} m³/t, k {basis.gas.decayRate} yr⁻¹, methane {basis.gas.methaneFraction*100}% by volume. Gas collection {basis.gas.management.collectionFraction*100}%, cover oxidation {basis.gas.management.coverOxidationFraction*100}%, energy allocation {basis.gas.management.energyFractionOfCollected*100}%, flare destruction {basis.gas.management.flareDestructionFraction*100}%. Collection starts {basis.collectionDelayYears} years after opening and ends {basis.collectionYearsAfterClosure} years after closure. Gas projection includes {basis.gas.postClosureYears} post-closure years.</p>
      <p>Generator {fmt(basis.gas.energy.installedCapacityKW??null)} kW, electrical efficiency {basis.gas.energy.electricalEfficiency*100}%, availability {basis.gas.energy.availabilityFraction*100}%, auxiliaries {basis.gas.energy.parasiticFraction*100}%, engine methane destruction {basis.gas.energy.methaneDestructionFraction*100}%. Methane LHV {basis.gas.energy.methaneLhvMJPerM3} MJ/m³, density {basis.gas.climate.methaneDensityKgPerM3} kg/m³. GWP {basis.gas.climate.methaneGwp}; electricity displacement {basis.gas.climate.electricityDisplacementTCO2ePerMWh} tCO₂e/MWh, heat displacement {basis.gas.climate.heatDisplacementTCO2ePerMWh} tCO₂e/MWh.</p>
      <p>These are illustrative common parameters, not saved laboratory settings or measured site values. Fleet requirements and compost facility sizing are not compared because their engineering-specific inputs are not yet stored. Not a full life-cycle assessment or a recommended final design.</p>
    </details>
  </section>
}
