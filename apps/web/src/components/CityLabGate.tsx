/* OE_M19_M20_BATCH */
import LocalizedNumberInput, { LocalizedNumberHint } from "./LocalizedNumberInput"
import { parseCanonicalEngineeringNumber } from "../../../../packages/core/src/localizedNumber"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useState, type ReactNode } from "react"
import { sakaryaCityScenario } from "../../../../packages/core/src/cityScenario"
import { cityScenarioDraft, scenarioFromCityDraft, type CityDraft } from "../../../../packages/core/src/cityWorkspace"
import { useCityWorkspace } from "./cityContext"
import ScenarioManager from "./ScenarioManager"
import GuidedProjectEntry from "./GuidedProjectEntry"
import ProjectWorkspaceEntry from './ProjectWorkspaceEntry'
import EngineeringWorkspaceEntry from './EngineeringWorkspaceEntry'
import { projectEntryCopy } from "../projectEntryCopy"
const fmt=(n:number,digits=2)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:digits})
const textFields: [keyof CityDraft,string][]=[["name","Scenario name"],["city","City"],["country","Country"]]
const numericFields: [keyof CityDraft,string][]=[["baseYear","Population reference year"],["basePopulation","Reference population"],["growth","Annual population growth (%)"],["baseWasteRate","Base waste rate (kg/person/day)"],["wasteGrowth","Annual waste rate growth (%)"],["startYear","First operating year"],["endYear","Last operating year"],["designYear","Design year"],["recycling","Recycling (% generated)"],["compost","Composting (% residual)"],["rejects","Compost rejects (% allocated feed)"],["days","Represented days per year"]]
function Stats({items}:{items:[string,string][]}){
  useOpenEnviroLanguage();
return <div className="lab-grid" aria-live="polite">{items.map(([name,value])=><div className="lab-stat" key={name}><small>{oeText(name)}</small><h3>{value}</h3></div>)}</div>}
export function CityEditor(){
  const language=useOpenEnviroLanguage(), guide=projectEntryCopy(language);

  const {state,setMode,apply,navigate}=useCityWorkspace()
  const [draft,setDraft]=useState(()=>cityScenarioDraft(state.result.scenario))
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const current=cityScenarioDraft(state.result.scenario)
  const dirty=Object.keys(current).some(k=>current[k as keyof CityDraft]!==draft[k as keyof CityDraft])
  const update=(key:keyof CityDraft,value:string)=>{setDraft(old=>({...old,[key]:value}));setError("");setNotice("")}
  const commit=()=>{try{if(numericFields.some(([key])=>!Number.isFinite(parseCanonicalEngineeringNumber(draft[key])))) throw new RangeError(language==='tr'?'Tüm sayısal alanlara geçerli değerler girin.':language==='de'?'Geben Sie gültige Werte in alle Zahlenfelder ein.':'Enter valid values in all numeric fields.');setDraft(cityScenarioDraft(apply(scenarioFromCityDraft(draft,state.result.scenario))));setError("");setNotice("Scenario applied to the shared workspace.")}catch(e){setError(e instanceof Error?e.message:"Invalid scenario.");setNotice("")}}
  return <section className="calculator" id="city-scenario">
    <p className="eyebrow">{oeText("CITY WORKSPACE / SCHEMA V1")}</p><h2>{oeText("City Scenario")}</h2>
    <p className="lab-description">{oeText("Independent labs preserve their local inputs. Connected City shares one validated city scenario. Engineering-specific settings such as vehicle sizes, feed chemistry, geometry and gas recovery remain editable in the relevant lab.")}</p>
    <div className="lab-actions"><button type="button" aria-pressed={state.mode==="independent"} onClick={()=>setMode("independent")}>{oeText("Independent Labs")}</button><button type="button" aria-pressed={state.mode==="connected"} onClick={()=>setMode("connected")}>{oeText("Connected City")}</button></div>
    <p role="status">{oeText("Active mode: ")}<strong>{state.mode==="connected"?oeText("Connected City"):oeText("Independent Labs")}</strong>{oeText(" · committed scenario: ")}{state.result.scenario.name} ({state.result.scenario.designYear})</p>
    <GuidedProjectEntry onApply={(scenario,guidedDraft)=>{if(dirty&&!window.confirm(guide.confirm))return false;setDraft(cityScenarioDraft(apply(scenario,{guidedDraft})));setError("");setNotice(guide.applied);return true}}/>
    <ProjectWorkspaceEntry onApply={(scenario,document,expectedRevision)=>{if(dirty&&!window.confirm(guide.confirm))return false;setDraft(cityScenarioDraft(apply(scenario,{document,expectedRevision})));setError('');setNotice('');return true}} onNavigate={(direction,expectedRevision)=>{if(dirty&&!window.confirm(guide.confirm))return false;setDraft(cityScenarioDraft(navigate(direction,expectedRevision)));setError('');setNotice('');return true}}/>
    <EngineeringWorkspaceEntry onApply={(scenario,document,expectedRevision,commitModels)=>{if(dirty&&!window.confirm(guide.confirm))return false;commitModels(()=>setDraft(cityScenarioDraft(apply(scenario,{document,expectedRevision}))));setError('');setNotice('');return true}}/>
    <p className="lab-description">{guide.expert}</p>
    <form onSubmit={e=>{e.preventDefault();commit()}}>
      <LocalizedNumberHint />
      <div className="lab-grid">{textFields.map(([key,label])=><div key={key}><label htmlFor={key==="name"?"oe-city-scenario-name":`city-${key}`}>{oeText(label)}</label><input id={key==="name"?"oe-city-scenario-name":`city-${key}`} value={draft[key]} onChange={e=>update(key,e.target.value)}/></div>)}{numericFields.map(([key,label])=><div key={key}><label htmlFor={`city-${key}`}>{oeText(label)}</label><LocalizedNumberInput id={`city-${key}`} value={draft[key]} onValueChange={value=>update(key,value)}/></div>)}</div>
      <div className="lab-actions"><button type="submit">{oeText("Apply city scenario")}</button><button type="button" onClick={()=>{setDraft(cityScenarioDraft(state.result.scenario));setError("");setNotice("")}}>{oeText("Discard edits")}</button><button type="button" onClick={()=>{if(dirty&&!window.confirm(guide.legacyConfirm))return;const s=sakaryaCityScenario();apply(s);setDraft(cityScenarioDraft(s));setError("");setNotice("Sakarya reference restored.")}}>{oeText("Restore Sakarya")}</button></div>
    </form>
    <p className="lab-description">{guide.legacy}</p>
    {dirty&&<p className="lab-description">{oeText("Unapplied edits. All connected outputs still use the last committed scenario.")}</p>}
    {error&&<p role="alert" className="error-message">{oeText("Not applied: ")}{error}{oeText(" The previous scenario is still active.")}</p>}
    {notice&&<p role="status">{notice}</p>}
    {state.result.warnings.map(w=><p className="lab-description" key={w}>{w}</p>)}
    <ScenarioManager scenario={state.result.scenario} dirty={dirty} onLoad={scenario=>{
      if(dirty&&!window.confirm("Load this saved scenario and discard unapplied city edits?"))return false
      setDraft(cityScenarioDraft(apply(scenario)));setError("");setNotice("Saved city scenario applied to the shared workspace.");return true
    }}/>
    <p className="lab-description">{oeText("Connected fleet network uses total generated waste; compost uses allocated incoming wet mass; landfill and gas use the full annual schedule. No automatic chemistry or facility design assumptions are inferred from diversion rates.")}</p>
  </section>
}
export default function CityLabGate({kind,children}:{kind:"population"|"waste";children:ReactNode}){
  useOpenEnviroLanguage();

  const {state}=useCityWorkspace(), connected=state.mode==="connected", r=state.result, d=r.design
  return <>
    <div id={kind==="population"?"city-population-lab":"city-waste-lab"}>
      {/* Keep original components mounted to retain their independent input state. */}
      <div hidden={connected} style={connected?{display:"none"}:undefined}>{children}</div>
      {connected&&<section className="calculator">
        <p className="eyebrow">{kind==="population"?oeText("LAB 01"):oeText("LAB 02")}{oeText(" / CONNECTED CITY")}</p>
        <h2>{kind==="population"?oeText("Population Lab"):oeText("Waste Lab")} — {r.scenario.city.name} {d.year}</h2>
        <p className="lab-description">{oeText("Read-only shared inputs. ")}<a href="#city-scenario">{oeText("Edit the central scenario")}</a>{oeText(" or switch to Independent Labs for the original calculators.")}</p>
        {kind==="population"?<><Stats items={[["Reference year",String(r.scenario.projection.baseYear)],["Reference population",fmt(r.scenario.projection.basePopulation,0)],["Annual geometric growth",fmt(r.scenario.projection.annualPopulationGrowth*100,5)+"%"],["Design population",fmt(d.population,0)]]}/><details className="formula-note"><summary>{oeText("Annual population projection")}</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Year")}</th><th>{oeText("Population")}</th></tr></thead><tbody>{r.schedule.rows.map(y=><tr key={y.year}><td>{y.year}</td><td>{fmt(y.population,0)}</td></tr>)}</tbody></table></div></details></>:<><Stats items={[["Generated (t/day)",fmt(d.dailyGenerated)],["Recycling (t/day)",fmt(d.dailyRecycled)],["Residual (t/day)",fmt(d.dailyResidual)],["Compost feed (t/day)",fmt(d.dailyCompostFeed)],["Compost rejects (t/day)",fmt(d.dailyCompostReject)],["Composting pathway, net (t/day)",fmt(d.dailyCompostRetained)],["Landfill including rejects (t/day)",fmt(d.dailyLandfill)],["Lifetime landfill mass (t)",fmt(r.schedule.totalLandfillMass)]]}/><p>{oeText("Mass balance: generated = recycled + compost pathway net of rejects + landfill including rejects. Residual and compost feed are intermediate streams, not additional destinations.")}</p></>}
      </section>}
    </div>
  </>
}
