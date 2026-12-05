import { useState, type ReactNode } from "react"
import { sakaryaCityScenario } from "../../../../packages/core/src/cityScenario"
import { cityScenarioDraft, scenarioFromCityDraft, type CityDraft } from "../../../../packages/core/src/cityWorkspace"
import { useCityWorkspace } from "./cityContext"
import ScenarioManager from "./ScenarioManager"
const fmt=(n:number,digits=2)=>n.toLocaleString("en-US",{maximumFractionDigits:digits})
const textFields: [keyof CityDraft,string][]=[["name","Scenario name"],["city","City"],["country","Country"]]
const numericFields: [keyof CityDraft,string][]=[["baseYear","Population reference year"],["basePopulation","Reference population"],["growth","Annual population growth (%)"],["baseWasteRate","Base waste rate (kg/person/day)"],["wasteGrowth","Annual waste rate growth (%)"],["startYear","First operating year"],["endYear","Last operating year"],["designYear","Design year"],["recycling","Recycling (% generated)"],["compost","Composting (% residual)"],["rejects","Compost rejects (% allocated feed)"],["days","Represented days per year"]]
function Stats({items}:{items:[string,string][]}){return <div className="lab-grid" aria-live="polite">{items.map(([name,value])=><div className="lab-stat" key={name}><small>{name}</small><h3>{value}</h3></div>)}</div>}
function CityEditor(){
  const {state,setMode,apply}=useCityWorkspace()
  const [draft,setDraft]=useState(()=>cityScenarioDraft(state.result.scenario))
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const current=cityScenarioDraft(state.result.scenario)
  const dirty=Object.keys(current).some(k=>current[k as keyof CityDraft]!==draft[k as keyof CityDraft])
  const update=(key:keyof CityDraft,value:string)=>{setDraft(old=>({...old,[key]:value}));setError("");setNotice("")}
  const commit=()=>{try{setDraft(cityScenarioDraft(apply(scenarioFromCityDraft(draft,state.result.scenario))));setError("");setNotice("Scenario applied to the shared workspace.")}catch(e){setError(e instanceof Error?e.message:"Invalid scenario.");setNotice("")}}
  return <section className="calculator" id="city-scenario">
    <p className="eyebrow">CITY WORKSPACE / SCHEMA V1</p><h2>City Scenario</h2>
    <p className="lab-description">Independent labs preserve their local inputs. Connected City shares one validated city scenario. Engineering-specific settings such as vehicle sizes, feed chemistry, geometry and gas recovery remain editable in the relevant lab.</p>
    <div className="lab-actions"><button type="button" aria-pressed={state.mode==="independent"} onClick={()=>setMode("independent")}>Independent Labs</button><button type="button" aria-pressed={state.mode==="connected"} onClick={()=>setMode("connected")}>Connected City</button></div>
    <p role="status">Active mode: <strong>{state.mode==="connected"?"Connected City":"Independent Labs"}</strong> · committed scenario: {state.result.scenario.name} ({state.result.scenario.designYear})</p>
    <form onSubmit={e=>{e.preventDefault();commit()}}>
      <div className="lab-grid">{textFields.map(([key,label])=><div key={key}><label htmlFor={`city-${key}`}>{label}</label><input id={`city-${key}`} value={draft[key]} onChange={e=>update(key,e.target.value)}/></div>)}{numericFields.map(([key,label])=><div key={key}><label htmlFor={`city-${key}`}>{label}</label><input id={`city-${key}`} type="number" step="any" value={draft[key]} onChange={e=>update(key,e.target.value)}/></div>)}</div>
      <div className="lab-actions"><button type="submit">Apply city scenario</button><button type="button" onClick={()=>{setDraft(cityScenarioDraft(state.result.scenario));setError("");setNotice("")}}>Discard edits</button><button type="button" onClick={()=>{const s=sakaryaCityScenario();apply(s);setDraft(cityScenarioDraft(s));setError("");setNotice("Sakarya reference restored.")}}>Restore Sakarya</button></div>
    </form>
    {dirty&&<p className="lab-description">Unapplied edits. All connected outputs still use the last committed scenario.</p>}
    {error&&<p role="alert" className="error-message">Not applied: {error} The previous scenario is still active.</p>}
    {notice&&<p role="status">{notice}</p>}
    {state.result.warnings.map(w=><p className="lab-description" key={w}>{w}</p>)}
    <ScenarioManager scenario={state.result.scenario} dirty={dirty} onLoad={scenario=>{
      if(dirty&&!window.confirm("Load this saved scenario and discard unapplied city edits?"))return false
      setDraft(cityScenarioDraft(apply(scenario)));setError("");setNotice("Saved city scenario applied to the shared workspace.");return true
    }}/>
    <p className="lab-description">Connected fleet network uses total generated waste; compost uses allocated incoming wet mass; landfill and gas use the full annual schedule. No automatic chemistry or facility design assumptions are inferred from diversion rates.</p>
  </section>
}
export default function CityLabGate({kind,children}:{kind:"population"|"waste";children:ReactNode}){
  const {state}=useCityWorkspace(), connected=state.mode==="connected", r=state.result, d=r.design
  return <>
    {kind==="population"&&<CityEditor/>}
    <div id={kind==="population"?"city-population-lab":"city-waste-lab"}>
      {/* Keep original components mounted to retain their independent input state. */}
      <div hidden={connected} style={connected?{display:"none"}:undefined}>{children}</div>
      {connected&&<section className="calculator">
        <p className="eyebrow">{kind==="population"?"LAB 01":"LAB 02"} / CONNECTED CITY</p>
        <h2>{kind==="population"?"Population Lab":"Waste Lab"} — {r.scenario.city.name} {d.year}</h2>
        <p className="lab-description">Read-only shared inputs. <a href="#city-scenario">Edit the central scenario</a> or switch to Independent Labs for the original calculators.</p>
        {kind==="population"?<><Stats items={[["Reference year",String(r.scenario.projection.baseYear)],["Reference population",fmt(r.scenario.projection.basePopulation,0)],["Annual geometric growth",fmt(r.scenario.projection.annualPopulationGrowth*100,5)+"%"],["Design population",fmt(d.population,0)]]}/><details className="formula-note"><summary>Annual population projection</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>Year</th><th>Population</th></tr></thead><tbody>{r.schedule.rows.map(y=><tr key={y.year}><td>{y.year}</td><td>{fmt(y.population,0)}</td></tr>)}</tbody></table></div></details></>:<><Stats items={[["Generated (t/day)",fmt(d.dailyGenerated)],["Recycling (t/day)",fmt(d.dailyRecycled)],["Residual (t/day)",fmt(d.dailyResidual)],["Compost feed (t/day)",fmt(d.dailyCompostFeed)],["Compost rejects (t/day)",fmt(d.dailyCompostReject)],["Composting pathway, net (t/day)",fmt(d.dailyCompostRetained)],["Landfill including rejects (t/day)",fmt(d.dailyLandfill)],["Lifetime landfill mass (t)",fmt(r.schedule.totalLandfillMass)]]}/><p>Mass balance: generated = recycled + compost pathway net of rejects + landfill including rejects. Residual and compost feed are intermediate streams, not additional destinations.</p></>}
      </section>}
    </div>
  </>
}
