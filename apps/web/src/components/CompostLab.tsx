/* OE_M19_M20_BATCH */
/* OE_LOCALIZED_NUMBER_M1903 */
import LocalizedNumberInput, { LocalizedNumberHint } from "./LocalizedNumberInput"
import { parseCanonicalEngineeringNumber } from "../../../../packages/core/src/localizedNumber"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useLayoutEffect, useState } from "react"
import { FacilityGeometryStudio } from "./GeometryStudio"
import { useDashboardReport } from "./dashboardContext"
import { compostDashboardReport } from "../../../../packages/core/src/cityDashboard"
import { useCityWorkspace } from "./cityContext"
import { cityConnections } from "../../../../packages/core/src/cityWorkspace"
import { resolveCompostFeedLoad } from "../../../../packages/core/src/compostFeedLoad"
import type { CompostFeedSource, CompostLoadSnapshot } from "../../../../packages/core/src/compostFeedLoad"
import { calculateCompostMix } from "../../../../packages/core/src/compostMix"
import { calculateCompostAeration, sakaryaAerobicMaterials, defaultAerationSettings } from "../../../../packages/core/src/compostAeration"
import { calculateCompostRecipe, scaleCompostFeed } from "../../../../packages/core/src/compostScenario"
import type { MaterialProperties, RecipeChoice } from "../../../../packages/core/src/compostScenario"
import { calculateWindrowGeometry, calculateWindrowCapacity, sakaryaWindrowGeometry } from "../../../../packages/core/src/windrowGeometry"
import type { WindrowGeometryInput } from "../../../../packages/core/src/windrowGeometry"
import { calculateCompostFacility, sakaryaFacilityDefaults } from "../../../../packages/core/src/compostFacility"
import { syntheticCompostDefaults } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"
import {compostSettingsDraft,compostSettingsFromDraft,type CompostRaw} from '../operationsLabAdapters'

type Properties = Record<keyof MaterialProperties, string>
type FeedDraft = { id: number; share: string; properties: Properties }
type Field = [keyof Properties, string]
const propertyFields: Field[] = [
  ["moistureFraction", "Moisture (% wet basis)"],
  ["carbonFraction", "Carbon (% dry basis)"],
  ["nitrogenFraction", "Nitrogen (% dry basis)"],
  ["hydrogenFraction", "Hydrogen (% dry basis)"],
  ["oxygenFraction", "Oxygen (% dry basis)"],
  ["oxidationFraction", "Assumed oxidation (%)"]
]
const referenceFeed = { early: 477.17700771124566, final: 766.3723861496301 }
const [food, paper, ash, wood] = sakaryaAerobicMaterials(70, 0)
function draft(p: MaterialProperties): Properties {
  return { name: p.name, moistureFraction: String(p.moistureFraction * 100),
    carbonFraction: String(p.carbonFraction * 100), nitrogenFraction: String(p.nitrogenFraction * 100),
    hydrogenFraction: String(p.hydrogenFraction * 100), oxygenFraction: String(p.oxygenFraction * 100),
    oxidationFraction: String(p.oxidationFraction * 100) }
}
function defaultFeed(historical=false): FeedDraft[] {
  return historical?[food, paper, ash].map((m, id) => ({ id, share: String(m.wetMass / 70 * 100), properties: draft(m) }))
    :syntheticCompostDefaults().feed.map((m,id)=>({id,share:String(m.share*100),properties:draft(m.material)}))
}
function number(value: string, label: string) {
  const parsed = parseCanonicalEngineeringNumber(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new RangeError(`${label}: enter a finite non-negative number.`)
  }
  return parsed
}
function percent(value: string, label: string) {
  const v = number(value, label) / 100
  if (v > 1) throw new RangeError(`${label}: enter a percentage from 0 to 100.`)
  return v
}
function properties(p: Properties): MaterialProperties {
  return { name: p.name, moistureFraction: percent(p.moistureFraction, "Moisture"),
    carbonFraction: percent(p.carbonFraction, "Carbon"), nitrogenFraction: percent(p.nitrogenFraction, "Nitrogen"),
    hydrogenFraction: percent(p.hydrogenFraction, "Hydrogen"), oxygenFraction: percent(p.oxygenFraction, "Oxygen"),
    oxidationFraction: percent(p.oxidationFraction, "Oxidation") }
}
function attempt<T>(calculate: () => T): { value: T | null; error: string } {
  try { return { value: calculate(), error: "" } }
  catch (err) { return { value: null, error: err instanceof Error ? err.message : "Invalid input." } }
}
function format(v: number | null, decimals = 2) {
  return v === null || !Number.isFinite(v) ? "—" : v.toLocaleString(oeLocale(), { maximumFractionDigits: decimals })
}
function ratio(v: number | null) { return v === null ? "—" : `${format(v)} : 1` }
function moisture(v: number | null) { return v === null ? "—" : `${format(v * 100)}%` }
function Numeric({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  useOpenEnviroLanguage();

  return <div><label htmlFor={`compost-${id}`}>{oeText(label)}</label><LocalizedNumberInput id={`compost-${id}`} value={value} onValueChange={onChange} /></div>
}
function MaterialEditor({ id, data, update }: { id: string; data: Properties; update: (key: keyof Properties, value: string) => void }) {
  useOpenEnviroLanguage();

  return <div className="lab-grid">
    <div><label htmlFor={`compost-${id}-name`}>{oeText("Material name")}</label><input id={`compost-${id}-name`} value={data.name} onChange={e => update("name", e.target.value)} /></div>
    {propertyFields.map(([key, label]) => <Numeric key={key} id={`${id}-${key}`} label={oeText(label)} value={data[key]} onChange={v => update(key, v)} />)}
  </div>
}
function Stats({ items }: { items: { label: string; value: string; unit?: string }[] }) {
  useOpenEnviroLanguage();

  return <div className="lab-grid" aria-live="polite">{items.map(item => <div className="lab-stat" key={item.label}><small>{oeText(item.label)}</small><h3>{item.value}</h3>{item.unit && <p>{oeText(item.unit)}</p>}</div>)}</div>
}
function ErrorText({ message }: { message: string }) {
  useOpenEnviroLanguage();
 return message ? <p className="error-message" role="alert">{message}</p> : null }
function Breakdown({ items }: { items: { label: string; value: number; color: string }[] }) {
  useOpenEnviroLanguage();

  const total = items.reduce((s, x) => s + x.value, 0)
  return <><div className="allocation-bar" role="img" aria-label={items.map(x => `${x.label}: ${format(x.value)}`).join("; ")}>
    {items.map(x => <div key={x.label} style={{ backgroundColor: x.color, width: `${total > 0 ? x.value / total * 100 : 0}%` }} />)}
  </div><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th scope="col">{oeText("Stream")}</th><th scope="col">{oeText("Value")}</th></tr></thead><tbody>{items.map(x => <tr key={x.label}><th scope="row">{x.label}</th><td>{format(x.value)}</td></tr>)}</tbody></table></div></>
}
const geometryFields: [keyof WindrowGeometryInput, string][] = [["baseWidth", "Base width (m)"], ["topWidth", "Top width (m)"], ["height", "Height (m)"], ["length", "Length (m)"], ["aisleWidth", "Aisle width (m)"], ["endClearance", "Clearance at each end (m)"]]
const defaultGeometry = (historical=false) => Object.fromEntries(geometryFields.map(([k]) => [k, String((historical?sakaryaWindrowGeometry:syntheticCompostDefaults().geometry)[k])])) as Record<keyof WindrowGeometryInput, string>
const defaultProcess = (historical=false) => historical?({ density: String(sakaryaFacilityDefaults.bulkDensity), active: String(sakaryaFacilityDefaults.activeDays), curing: String(sakaryaFacilityDefaults.curingDays), reduction: "40", support: "30", loss: "40", productMoisture: "40" }):syntheticCompostDefaults().process
const defaultAir = () => ({ oxygen: String(defaultAerationSettings.oxygenMassFraction * 100), density: String(defaultAerationSettings.airDensity), factor: String(defaultAerationSettings.airFactor), hours: String(defaultAerationSettings.deliveryHours) })
const modes: [RecipeChoice["mode"], string][] = [["manual", "Manual recipe"], ["moisture", "Target moisture"], ["cn", "Target C/N"], ["joint", "Both targets"]]
function WindrowSketch({ g }: { g: WindrowGeometryInput }) {
  useOpenEnviroLanguage();

  const scale = Math.min(320 / (2 * g.baseWidth + g.aisleWidth), 95 / g.height)
  const start = 170 - (2 * g.baseWidth + g.aisleWidth) * scale / 2
  return <svg viewBox="0 0 340 175" style={{ display: "block", width: "100%", maxWidth: "650px", margin: "12px auto" }} role="img" aria-label={`Two windrows: base ${g.baseWidth} m, top ${g.topWidth} m, height ${g.height} m, aisle ${g.aisleWidth} m`}>
    <line x1="4" x2="336" y1="121" y2="121" stroke="var(--oe-c-789486,#789486)" strokeWidth="2" />
    {[start, start + (g.baseWidth + g.aisleWidth) * scale].map((x, i) => <path key={i} d={`M${x} 120 L${x + (g.baseWidth - g.topWidth) * scale / 2} ${120 - g.height * scale} H${x + (g.baseWidth + g.topWidth) * scale / 2} L${x + g.baseWidth * scale} 120 Z`} fill="var(--oe-c-92714f,#92714f)" stroke="var(--oe-c-d6a477,#d6a477)" />)}
    <text x="170" y="12" fontSize="10" fill="var(--oe-c-aabdb0,#aabdb0)" textAnchor="middle">{oeText("Height ")}{format(g.height)}{oeText(" m · Top ")}{format(g.topWidth)} m</text>
    <text x="170" y="143" fontSize="11" fill="var(--oe-c-e7eee9,#e7eee9)" textAnchor="middle">{oeText("Base ")}{format(g.baseWidth)}{oeText(" m · Aisle ")}{format(g.aisleWidth)} m</text>
    <text x="170" y="160" fontSize="10" fill="var(--oe-c-aabdb0,#aabdb0)" textAnchor="middle">{oeText("Cross-section · conceptual, not a stability assessment")}</text>
  </svg>
}

export default function CompostLab({ allocation: independentAllocation }: { allocation: CompostLoadSnapshot | null }) {
  const language=useOpenEnviroLanguage();

  const {state,operations}=useCityWorkspace()
  const connected=state.mode==="connected"
  const [localSource, setSource] = useState<CompostFeedSource>("manual")
  const source:CompostFeedSource=connected?"allocated":localSource
  const allocation=connected?cityConnections(state)!.compost:independentAllocation
  const [feedMass, setFeedMass] = useState(String(syntheticCompostDefaults().feedMass))
  const [feed, setFeed] = useState(()=>defaultFeed())
  const [amendment, setAmendment] = useState(() => draft(syntheticCompostDefaults().amendment))
  const [mode, setMode] = useState<RecipeChoice["mode"]>("moisture")
  const [targetMoisture, setTargetMoisture] = useState("55")
  const [targetCN, setTargetCN] = useState("30")
  const [manualAmendment, setManualAmendment] = useState("0")
  const [manualWater, setManualWater] = useState("0")
  const [air, setAir] = useState(defaultAir)
  const [geometry, setGeometry] = useState(()=>defaultGeometry())
  const [process, setProcess] = useState(()=>defaultProcess())
  const basis=useExpertProvenance({feedMass,feed,amendment,mode,targetMoisture,targetCN,manualAmendment,manualWater,air,geometry,process})
  function reset(mass: number) {
    setSource("manual")
    setFeedMass(String(mass)); setFeed(defaultFeed(true)); setAmendment(draft(wood)); setMode("moisture")
    setTargetMoisture("55"); setTargetCN("30"); setManualAmendment("0"); setManualWater("0")
    setAir(defaultAir()); setGeometry(defaultGeometry(true)); setProcess(defaultProcess(true))
    basis.select('historical',{feedMass:String(mass),feed:defaultFeed(true),amendment:draft(wood),mode:'moisture',targetMoisture:'55',targetCN:'30',manualAmendment:'0',manualWater:'0',air:defaultAir(),geometry:defaultGeometry(true),process:defaultProcess(true)})
  }
  function updateFeed(id: number, change: (r: FeedDraft) => FeedDraft) { setFeed(old => old.map(r => r.id === id ? change(r) : r)) }
  const input = attempt(() => scaleCompostFeed(resolveCompostFeedLoad(source, source === "manual" && feedMass.trim() ? String(parseCanonicalEngineeringNumber(feedMass)) : feedMass, allocation), feed.map(r => ({ share: percent(r.share, "Feed share"), material: properties(r.properties) }))))
  const initial = attempt(() => input.value ? calculateCompostMix(input.value) : null)
  const recipe = attempt(() => {
    if (!input.value || !initial.value) return null
    const choice: RecipeChoice = mode === "manual" ? { mode, amendmentMass: number(manualAmendment, "Amendment mass"), waterMass: number(manualWater, "Water mass") }
      : mode === "moisture" ? { mode, targetMoisture: percent(targetMoisture, "Target moisture") }
      : mode === "cn" ? { mode, targetCN: number(targetCN, "Target C/N") }
      : { mode, targetMoisture: percent(targetMoisture, "Target moisture"), targetCN: number(targetCN, "Target C/N") }
    return calculateCompostRecipe(input.value, properties(amendment), choice)
  })
  const mix = recipe.value?.feasible ? recipe.value.mix : null
  const aeration = attempt(() => recipe.value?.feasible ? calculateCompostAeration(recipe.value.materials, {
    oxygenMassFraction: percent(air.oxygen, "Oxygen mass percentage"), airDensity: number(air.density, "Air density"),
    airFactor: number(air.factor, "Air supply factor"), deliveryHours: number(air.hours, "Delivery hours")
  }) : null)
  const geo = attempt(() => Object.fromEntries(geometryFields.map(([k, label]) => [k, number(geometry[k], label)])) as WindrowGeometryInput)
  const pile = attempt(() => geo.value ? calculateWindrowGeometry(geo.value) : null)
  const capacity = attempt(() => geo.value && pile.value ? calculateWindrowCapacity({ geometry: geo.value, bulkDensity: number(process.density, "Wet bulk density"), requiredVolume: 0 }) : null)
  const facility = attempt(() => mix && geo.value && pile.value ? calculateCompostFacility({
    conditionedWetMass: mix.totalWetMass, initialMoistureFraction: mix.moistureFraction ?? 0,
    geometry: geo.value, bulkDensity: number(process.density, "Wet bulk density"), activeDays: number(process.active, "Active days"),
    curingDays: number(process.curing, "Curing days"), volumeReductionFraction: percent(process.reduction, "Volume reduction"),
    supportAreaFraction: number(process.support, "Support area") / 100, drySolidsLossFraction: percent(process.loss, "Dry-solids loss"),
    productMoistureFraction: percent(process.productMoisture, "Product moisture")
  }) : null)
  const operatingDraft:CompostRaw={feedMass,feed,amendment,mode,targetMoisture,targetCN,manualAmendment,manualWater,air,geometry,process}
  const captured=attempt(()=>compostSettingsFromDraft(operatingDraft))
  useLayoutEffect(()=>operations.registerCompost({
    read:()=>({input:input.error||recipe.error||aeration.error||geo.error||pile.error||capacity.error||facility.error?null:captured.value,status:basis.status,token:JSON.stringify({draft:operatingDraft,source:localSource,provenance:basis.snapshot})}),
    prepare:value=>{
      const next=compostSettingsDraft(operatingDraft,value),before=structuredClone(operatingDraft),provenance={...basis.snapshot}
      const write=(d:CompostRaw)=>{setFeed(d.feed);setAmendment(d.amendment);setMode(d.mode);setTargetMoisture(d.targetMoisture);setTargetCN(d.targetCN);setManualAmendment(d.manualAmendment);setManualWater(d.manualWater);setAir(d.air);setGeometry(d.geometry);setProcess(d.process)}
      return {nextToken:JSON.stringify({draft:next,source:localSource,provenance:{...provenance,baseline:''}}),apply:()=>{write(next);basis.markEdited()},restore:()=>{write(before);basis.restore(provenance)}}
    }
  }))
  useDashboardReport(compostDashboardReport(facility.value, facility.error || geo.error || pile.error || recipe.error || initial.error || input.error || (recipe.value && !recipe.value.feasible ? recipe.value.reason : "")))
  const f = facility.value
  const a = aeration.value
  return <section className="calculator" id="compost-lab">
    <p className="eyebrow">{oeText("LAB 04")}</p><h2>{oeText("Compost Lab")}</h2>
    <ExpertProvenance id="compost" basis={basis} linked={source!=='manual'}/>
    <p className="lab-description">{oeText("Design a conceptual composting process from feedstock to conditioned mixture, theoretical air demand, windrow dimensions and facility area. All stages use the same recipe.")}</p>
    <div className="lab-actions"><button type="button" disabled={connected} onClick={() => reset(referenceFeed.early)}>{oeText("Load Sakarya 2031")}</button><button type="button" data-oe-expert-reference="compost" disabled={connected} onClick={() => reset(referenceFeed.final)}>{oeText("Load Sakarya 2060 / reset")}</button></div>
    {basis.origin==='historical'&&<p className="lab-description">{oeText("ENVE307 illustrative residual-stream assumptions, not measured feed chemistry. Source-separated organics and screening are preferred; this example is not a recommendation to compost ash or mixed waste.")}</p>}
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("01 / FEEDSTOCK")}</p><h3>{oeText("Feedstock composition")}</h3>
      <LocalizedNumberHint />
      {connected&&<p className="formula-note">Connected City: incoming allocated compost feed in {state.result.design.year}. Recipe and process assumptions remain editable.</p>}
      <label htmlFor="compost-feed-source">Incoming feed source</label>
      <select id="compost-feed-source" value={source} disabled={connected} onChange={e => setSource(e.target.value as CompostFeedSource)} style={{ padding: "10px", background: "var(--oe-c-101914,#101914)", color: "var(--oe-c-e7eee9,#e7eee9)", border: "1px solid var(--oe-c-45614f,#45614f)", borderRadius: "6px", font: "inherit", maxWidth: "100%" }}>
        <option value="manual">Manual input</option>
        <option value="allocated">{connected?"Connected City - compost allocation":"Waste Lab - compost allocation"}</option>
      </select>
      {source === "manual" ? <Numeric id="feed" label={oeText("Incoming wet feed (t/day)")} value={feedMass} onChange={setFeedMass} /> : <div className="formula-note" aria-live="polite">
        <h3>Linked incoming wet feed</h3>
        <p>{format(allocation?.compost ?? null)}{oeText(" t/day")}</p>
        <p>Only the compost-bound waste mass is linked. Material shares, moisture, elemental composition and oxidation assumptions remain editable and independent of Waste Lab characterization. Confirm that the selected feed composition is appropriate for this stream.</p>
        <a href={connected?"#city-scenario":"#waste-lab"}>{connected?"Edit central city scenario":"Edit Waste Lab allocation"}</a>
      </div>}
      <p className="lab-description">{oeText("Enter wet-basis shares totaling 100%. Expand each material to edit its composition and assumed oxidation. CHON percentages are dry-basis.")}</p>
      {feed.map(row => <details className="formula-note" key={row.id}>
        <summary>{row.properties.name || "Unnamed material"} · {format(parseCanonicalEngineeringNumber(row.share), 4)}{oeText("% of incoming feed")}</summary>
        <Numeric id={`share-${row.id}`} label={oeText("Wet-basis feed share (%)")} value={row.share} onChange={v => updateFeed(row.id, r => ({ ...r, share: v }))} />
        <MaterialEditor id={`feed-${row.id}`} data={row.properties} update={(key, value) => updateFeed(row.id, r => ({ ...r, properties: { ...r.properties, [key]: value } }))} />
        <button type="button" disabled={feed.length <= 1} onClick={() => setFeed(old => old.filter(r => r.id !== row.id))}>{oeText("Remove material")}</button>
      </details>)}
      <div className="lab-actions"><button type="button" disabled={feed.length >= 12} onClick={() => setFeed(old => { const id = Math.max(...old.map(r => r.id)) + 1; return [...old, { id, share: "0", properties: { ...draft(food), name: `Material ${id + 1}` } }] })}>{oeText("Add material")}</button><button type="button" onClick={() => setFeed(old => old.map(r => ({ ...r, share: String(100 / old.length) })))}>{oeText("Equal shares")}</button></div>
      <ErrorText message={input.error || initial.error} />
      {initial.value && <Stats items={[{ label: "Initial wet feed", value: format(initial.value.totalWetMass), unit: "t/day" }, { label: "Initial moisture", value: moisture(initial.value.moistureFraction) }, { label: "Initial C/N", value: ratio(initial.value.carbonNitrogenRatio) }, { label: "Initial dry matter", value: format(initial.value.totalDryMass), unit: "t/day" }]} />}
    </div>
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("02 / CONDITIONING")}</p><h3>{oeText("Recipe optimizer")}</h3>
      <details className="formula-note"><summary>{oeText("Amendment material properties")}</summary><MaterialEditor id="amendment" data={amendment} update={(key, value) => setAmendment(old => ({ ...old, [key]: value }))} /></details>
      <label htmlFor="compost-mode">{oeText("Recipe strategy")}</label><select id="compost-mode" value={mode} onChange={e => setMode(e.target.value as RecipeChoice["mode"])} style={{ padding: "10px", background: "var(--oe-c-101914,#101914)", color: "var(--oe-c-e7eee9,#e7eee9)", border: "1px solid var(--oe-c-45614f,#45614f)", borderRadius: "6px", font: "inherit", maxWidth: "100%" }}>{modes.map(([key, label]) => <option key={key} value={key}>{oeText(label)}</option>)}</select>
      <div className="lab-grid">
        {mode === "manual" ? <><Numeric id="manual-amendment" label={oeText("Wet amendment (t/day)")} value={manualAmendment} onChange={setManualAmendment} /><Numeric id="manual-water" label={oeText("Pure water addition (t/day)")} value={manualWater} onChange={setManualWater} /></> : <>
          {mode !== "cn" && <Numeric id="target-moisture" label={oeText("Target moisture (%)")} value={targetMoisture} onChange={setTargetMoisture} />}
          {mode !== "moisture" && <Numeric id="target-cn" label={oeText("Target C/N mass ratio")} value={targetCN} onChange={setTargetCN} />}
        </>}
      </div>
      <ErrorText message={recipe.error || (recipe.value && !recipe.value.feasible ? recipe.value.reason : "")} />
      {!initial.value && <p className="lab-description">{oeText("Correct the feedstock inputs to calculate a recipe.")}</p>}
      {recipe.value?.feasible && <>
        {recipe.value.noIncomingFeed && mode !== "manual" && <p className="lab-description">{oeText("No incoming waste. Automatic additions are zero; targets are undefined for an empty mixture.")}</p>}
        <Stats items={[{ label: "Wet amendment", value: format(recipe.value.amendmentMass), unit: "t/day" }, { label: "Added water", value: format(recipe.value.waterMass), unit: "t/day" }, { label: "Conditioned mixture", value: format(recipe.value.mix.totalWetMass), unit: "t/day" }, { label: "Final moisture", value: moisture(recipe.value.mix.moistureFraction) }, { label: "Final C/N", value: ratio(recipe.value.mix.carbonNitrogenRatio) }]} />
        <Breakdown items={[{ label: "Incoming feed (t/day)", value: recipe.value.initial.totalWetMass, color: "var(--oe-c-537565,#537565)" }, { label: "Amendment (t/day)", value: recipe.value.amendmentMass, color: "var(--oe-c-d6a477,#d6a477)" }, { label: "Water (t/day)", value: recipe.value.waterMass, color: "var(--oe-c-60a5fa,#60a5fa)" }]} />
        <p className="lab-description">{oeText("Water and dry matter balance residual: ")}{format(recipe.value.mix.massBalanceError, 8)}{oeText(" t/day. Elemental C/N does not measure bioavailable carbon; meeting targets alone does not demonstrate compost quality.")}</p>
      </>}
    </div>
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("03 / AERATION")}</p><h3>{oeText("Theoretical oxygen and air demand")}</h3>
      <div className="lab-grid">{([ ["oxygen", "Oxygen (% dry air mass)"], ["density", "Air density (kg/m³)"], ["factor", "Total air supply factor"], ["hours", "Equivalent delivery hours/day"] ] as const).map(([k, label]) => <Numeric key={k} id={`air-${k}`} label={oeText(label)} value={air[k]} onChange={v => setAir(old => ({ ...old, [k]: v }))} />)}</div>
      <ErrorText message={aeration.error} />
      {!mix && <p className="lab-description">{oeText("A feasible recipe is required for air calculations.")}</p>}
      {a && <><Stats items={[{ label: "Stoichiometric oxygen", value: format(a.oxygenDemand), unit: "t O₂/day" }, { label: "Stoichiometric dry air", value: format(a.stoichiometricAirVolume, 0), unit: "m³/day" }, { label: "Design dry air", value: format(a.designAirVolume, 0), unit: "m³/day" }, { label: "Equivalent hourly air", value: format(a.equivalentHourlyAirVolume, 0), unit: "m³/h" }]} />
        <Breakdown items={a.components.map((m, i) => ({ label: `${m.name} (t O₂/day)`, value: m.oxygenDemand, color: ["var(--oe-c-83dba0,#83dba0)", "var(--oe-c-e3d3ad,#e3d3ad)", "var(--oe-c-8794a5,#8794a5)", "var(--oe-c-d6a477,#d6a477)", "var(--oe-c-60a5fa,#60a5fa)"][i % 5] }))} />
        <p className="lab-description">{oeText("Reaction CHON mass balance residual: ")}{format(a.reactionMassBalanceError, 8)}{oeText(" t/day. Assumed oxidation and theoretical air equivalents are not measured gas emissions or blower specifications.")}</p></>}
    </div>
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("04 / GEOMETRY")}</p><h3>{oeText("Windrow designer")}</h3>
      <div className="lab-grid">{geometryFields.map(([k, label]) => <Numeric key={k} id={`geometry-${k}`} label={oeText(label)} value={geometry[k]} onChange={v => setGeometry(old => ({ ...old, [k]: v }))} />)}<Numeric id="bulk-density" label={oeText("Wet bulk density (t/m³)")} value={process.density} onChange={v => setProcess(old => ({ ...old, density: v }))} /></div>
      <ErrorText message={geo.error || pile.error || capacity.error} />
      {geo.value && pile.value && <><WindrowSketch g={geo.value} /><Stats items={[{ label: "Cross-sectional area", value: format(pile.value.crossSectionArea), unit: "m²" }, { label: "Volume per windrow", value: format(pile.value.volume), unit: "m³" }, { label: "Planning area per windrow", value: format(pile.value.moduleArea), unit: "m²" }, { label: "Wet mass per windrow", value: format(capacity.value?.massPerWindrow ?? null), unit: "tonnes" }]} /></>}
    </div>
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("05 / FACILITY")}</p><h3>{oeText("Facility sizing and gross product yield")}</h3>
      <div className="lab-grid">{([ ["active", "Active composting (days)"], ["curing", "Curing (days)"], ["reduction", "Volume reduction before curing (%)"], ["support", "Additional support area (% of pads)"], ["loss", "Apparent dry-solids loss (%)"], ["productMoisture", "Final product moisture (%)"] ] as const).map(([k, label]) => <Numeric key={k} id={`process-${k}`} label={oeText(label)} value={process[k]} onChange={v => setProcess(old => ({ ...old, [k]: v }))} />)}</div>
      <p className="lab-description">{oeText("Uses the conditioned wet feed and actual recipe moisture above. Volume reduction and apparent dry-solids loss are independent assumptions. Air results are not used to infer decomposition kinetics.")}</p>
      <ErrorText message={facility.error} />
      {!mix && <p className="lab-description">{oeText("A feasible recipe is required to size the facility.")}</p>}
      {f && <><Stats items={[{ label: "Total facility area", value: format(f.totalAreaHa), unit: "ha" }, { label: "Total windrows", value: format(f.totalWindrows, 0), unit: `${f.active.count} active + ${f.curing.count} curing` }, { label: "Active inventory", value: format(f.active.requiredVolume), unit: "m³" }, { label: "Curing inventory", value: format(f.curing.requiredVolume), unit: "m³" }]} />
        <Breakdown items={[{ label: "Active pad (ha)", value: f.active.padAreaHa, color: "var(--oe-c-348449,#348449)" }, { label: "Curing pad (ha)", value: f.curing.padAreaHa, color: "var(--oe-c-8da253,#8da253)" }, { label: "Support / buffer (ha)", value: f.supportArea / 10000, color: "var(--oe-c-64748b,#64748b)" }]} />
        {geo.value && <FacilityGeometryStudio facility={f} geometry={geo.value}/>}
        <h3>{oeText("Apparent solids and water balance")}</h3><Stats items={[{ label: "Gross wet product", value: format(f.product.grossWetProduct), unit: "t/day" }, { label: "Gross product / feed", value: moisture(f.product.grossProductYield) }, { label: "Apparent dry-solids loss", value: format(f.product.apparentDrySolidsLoss), unit: "t/day" }, { label: f.product.netWaterRemoval < 0 ? "Net water addition" : "Net water removal", value: format(Math.abs(f.product.netWaterRemoval)), unit: "t/day" }]} />
        <p className="lab-description">{oeText("Mass balance residual: ")}{format(f.product.massBalanceError, 8)}{oeText(" t/day. Gross product is not certified compost. Apparent dry-solids loss is not measured gas mass.")}</p></>}
    </div>
    <div className="formula-note"><h3>{oeText("Model limitations")}</h3><p>{basis.origin==='historical'?oeText("Conceptual steady-state sizing using illustrative ENVE307 Sakarya Sections 5.2–5.6 assumptions. No screening rejects, measured process kinetics, blower sizing, equipment clearance verification, site survey or compliance assessment. Independent engineering verification is required before real design or operation."):language==='tr'?'Kavramsal kararlı durum boyutlandırması. Ölçülmüş proses kinetiği, eleme artıkları, fan boyutlandırması, saha etüdü veya mevzuat değerlendirmesi içermez. Gerçek tasarım ve işletme için bağımsız mühendislik doğrulaması gerekir.':language==='de'?'Konzeptionelle stationäre Dimensionierung. Keine gemessene Prozesskinetik, Siebreste, Gebläseauslegung, Standortuntersuchung oder Konformitätsprüfung. Reale Planung und Betrieb erfordern unabhängige technische Prüfung.':'Conceptual steady-state sizing. No measured process kinetics, screening rejects, blower sizing, site survey or compliance assessment. Independent engineering verification is required before real design or operation.'}</p><p>The optional Waste Lab connection transfers only allocated wet compost feed mass. It does not infer sorting quality or material composition from the recycling percentage. Manual recipe additions remain explicit, even with zero incoming waste.</p></div>
  </section>
}
