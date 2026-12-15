/* OE_M19_M20_BATCH */
import OfflineStatus from "./components/OfflineStatus"
import "./responsiveAccessibility.css"
import "./tableReadability.css"
/* OE_LOCALIZED_NUMBER_M1903 */
import LocalizedNumberInput, { LocalizedNumberHint } from "./components/LocalizedNumberInput"
import { parseCanonicalEngineeringNumber } from "../../../packages/core/src/localizedNumber"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "./i18n/languageStore"
import LanguagePicker from "./i18n/LanguagePicker"
/* OE_ACCESSIBILITY_M1901 */
import { accessibilityCopy, focusNavigationTarget, preferredScrollBehavior, validWasteDraftNumber } from "./accessibility"
import "./accessibility.css"

import { useState , lazy, Suspense } from "react"

import CityProvider from "./components/CityProvider"
import DashboardProvider from "./components/DashboardProvider"
import CityDashboard from "./components/CityDashboard"
import PolicyComparisonEntry from "./components/PolicyComparisonEntry"
import CityLabGate, { CityEditor } from "./components/CityLabGate"
import { WorkspacePage, WorkspaceViewControls } from "./components/WorkspaceView"
import { useWorkspaceView } from "./useWorkspaceView"
import MaterialFlowExplorer from "./components/MaterialFlowExplorer"
import { useCityWorkspace } from "./components/cityContext"
import { dailyWaste } from "../../../packages/core/src/waste"
import { allocateWaste } from "../../../packages/core/src/wasteAllocation"
import { syntheticWasteDraft } from "../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./components/ExpertProvenance"
import { useExpertProvenance } from "./components/useExpertProvenance"
import EngineeringField from './components/EngineeringField'
import { fieldDescriptionId } from './cityFormPresentation'
import { cityFormCopy } from './cityFormCopy'

import PopulationLab from "./components/PopulationLab"
import WasteAllocationPanel from "./components/WasteAllocationPanel"
import WasteCharacterizationPanel from "./components/WasteCharacterizationPanel"
import FleetManager from "./components/FleetManager"
import CompostLab from "./components/CompostLab"
import ConnectedLandfillGas from "./components/ConnectedLandfillGas"
import WaterLabEntry from "./components/WaterLabEntry"
import MrfLabEntry from "./components/MrfLabEntry"
import AdLabEntry from "./components/AdLabEntry"
import WteLabEntry from "./components/WteLabEntry"
/* OE_DESIGN_WORKSPACE_D01 */
import WorkspaceNavigation from "./components/WorkspaceNavigation"
import WorkspaceLauncher, { QuickStart } from "./components/WorkspaceLauncher"
import { workspaceCopy } from "./workspaceNavigation"
import {projectEntryCopy} from "./projectEntryCopy"
import "./workspace.css"
import "./designTheme.css"
import ThemePicker from "./components/ThemePicker"
/* OE_ACADEMY_SPLIT_V1 */
const EngineeringAcademy = lazy(() => import("./components/EngineeringAcademy"))


const modules = [
  { id: "01", name: "Population Lab", description: "Population projection models" },
  { id: "02", name: "Waste Lab", description: "Waste generation and characterization" },
  { id: "03", name: "Fleet Manager", description: "Waste collection and transportation" },
  { id: "04", name: "Compost Lab", description: "Moisture, C/N ratio and aeration" },
  { id: "05", name: "Landfill Builder", description: "Capacity and landfill geometry" },
  { id: "06", name: "Gas Simulator", description: "Methane and landfill gas production" },
]

function AppContent() {
  const language = useOpenEnviroLanguage();
  const t = workspaceCopy[language]
  const formCopy = cityFormCopy(language)

  const {state}=useCityWorkspace()
  const connected=state.mode==="connected"
  const view=useWorkspaceView(connected)
  const [population, setPopulation] = useState(syntheticWasteDraft().population)
  const [wasteRate, setWasteRate] = useState(syntheticWasteDraft().wasteRate)
  const [recycling, setRecycling] = useState(syntheticWasteDraft().recycling)
  const [composting, setComposting] = useState(syntheticWasteDraft().composting)
  const wasteBasis=useExpertProvenance({population,wasteRate,recycling,composting})

  const p = Number(population)
  const r = parseCanonicalEngineeringNumber(wasteRate)

  const populationValid = validWasteDraftNumber(population, true)
  const wasteRateValid = Number.isFinite(r) && validWasteDraftNumber(wasteRate, false)
  const valid = populationValid && wasteRateValid

  const calculatedWaste = valid ? dailyWaste(p, r) : null
  const waste = calculatedWaste !== null && Number.isFinite(calculatedWaste)
    ? calculatedWaste
    : null
  const allocation = waste === null
    ? null
    : allocateWaste(waste, recycling / 100, composting / 100)

  return (
    <main className="container oe-workspace" data-oe-view-mode={view.focused?"focused":"all"} onClickCapture={view.intercept}>
      <a className="oe-skip-link" href="#oe-engineering-labs" onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        if (focusNavigationTarget(document.getElementById("oe-engineering-labs"), window.matchMedia("(prefers-reduced-motion: reduce)").matches)) event.preventDefault()
      }}>{accessibilityCopy(language).skipLabs}</a>
      <header className="oe-workspace-header" id="oe-workspace-top">
        <div className="oe-brand-lockup">
          <span className="oe-brand-symbol" aria-hidden="true"><svg viewBox="0 0 32 32" width="29" height="29" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 22C2 10 16 5 25 6c0 11-4 20-14 20M7 26l15-15M11 22l-1-7M15 18l7 1"/></svg></span>
          <div><div className="brand">OpenEnviro.</div><p className="oe-brand-subtitle">{t.brand}</p></div>
        </div>
        <div className="oe-header-tools"><span className="version">{t.version}</span><WorkspaceLauncher connected={connected} onNavigate={view.navigate}/><LanguagePicker /><ThemePicker /></div>
      </header>
      <WorkspaceNavigation connected={connected} onNavigate={view.navigate}/>
      <div className="oe-workspace-main">
      <WorkspaceViewControls focused={view.focused} page={view.page} onChange={view.change}/>
      <section className="hero" data-oe-page="overview" hidden={view.hidden("overview")} aria-labelledby="oe-workspace-title">
        <div className="oe-hero-copy">
          <p className="eyebrow">{t.eyebrow}</p>
          <h1 id="oe-workspace-title">{t.heading}</h1>
          <p className="description">{t.subheading}</p>
          <div className="oe-hero-actions"><a href="#oe-guided-start">{projectEntryCopy(language).title}</a><a href="#oe-unified-entry">{language==='tr'?'Karar stüdyosu':language==='de'?'Entscheidungsstudio':'Decision studio'} →</a><a href="#oe-engineering-labs">{t.modelsAction}</a></div>
        </div>
        <svg className="oe-hero-art" aria-hidden="true" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1.3">
          <circle cx="100" cy="100" r="86" opacity=".18"/><circle cx="100" cy="100" r="65" opacity=".34"/><circle cx="100" cy="100" r="43" opacity=".55"/>
          <path d="M100 14v172M14 100h172M39 39l122 122M161 39L39 161" opacity=".26"/><path d="M35 126 69 76 106 111 143 54 172 80M69 76l74-22M106 111l66-31M35 126l67 41 70-87" strokeWidth="1.5" opacity=".75"/>
          {[ [35,126],[69,76],[106,111],[143,54],[172,80],[102,167] ].map(([x,y])=><circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="currentColor" stroke="none"/>)}
          <circle cx="100" cy="100" r="12" strokeWidth="1.8"/><circle cx="100" cy="100" r="3" fill="currentColor" stroke="none"/>
        </svg>
      </section>
      <OfflineStatus />
      <WorkspacePage page="overview" hidden={view.hidden("overview")}><PolicyComparisonEntry /></WorkspacePage>
      <QuickStart hidden={view.hidden("overview")}/>

      <a className="oe-academy-link" data-oe-page="overview" hidden={view.hidden("overview")} href="#engineering-academy">{oeText("Explore Engineering Academy →")}</a>
      <WorkspacePage page="overview" hidden={view.hidden("overview")}><CityDashboard /><MaterialFlowExplorer /></WorkspacePage>

      <h2 id="oe-engineering-labs" data-oe-page="overview" hidden={view.hidden("overview")} tabIndex={-1}>{oeText("Engineering Labs")}</h2>

      <nav className="modules" data-oe-page="overview" hidden={view.hidden("overview")} aria-labelledby="oe-engineering-labs">
        {modules.map(module => (
          <article className="module" key={module.id}>
            <span className="number">{module.id}</span>
            <h3>{oeText(module.name)}</h3>
            <p>{oeText(module.description)}</p>

            {module.id === "01" ? (
              <a href={connected?"#city-population-lab":"#population-lab"}>{oeText("Open simulator →")}</a>
            ) : module.id === "02" ? (
              <a href={connected?"#city-waste-lab":"#waste-lab"}>{oeText("Open calculator →")}</a>
            ) : module.id === "03" ? (
              <a href="#fleet-lab">{oeText("Open fleet simulator →")}</a>
            ) : module.id === "04" ? (
              <a href="#compost-lab">{oeText("Open compost simulator →")}</a>
            ) : module.id === "05" ? (
              <a href="#landfill-lab">{oeText("Open landfill builder →")}</a>
            ) : module.id === "06" ? (
              <a href="#gas-lab">{oeText("Open gas simulator →")}</a>
            ) : (
              <small>{oeText("Planned module")}</small>
            )}
          </article>
        ))}
      </nav>

      <WorkspacePage page="scenario" hidden={view.hidden("scenario")}><CityEditor /></WorkspacePage>
      <WorkspacePage page="population" hidden={view.hidden("population")}><CityLabGate kind="population">
      <PopulationLab
        onUsePopulation={value => {
          setPopulation(String(value))
          if (view.navigate("#waste-lab")) return

          document
            .getElementById("waste-lab")
            ?.scrollIntoView({ behavior: preferredScrollBehavior(window.matchMedia("(prefers-reduced-motion: reduce)").matches) })
        }}
      />

      </CityLabGate></WorkspacePage>
      <WorkspacePage page="waste" hidden={view.hidden("waste")}><CityLabGate kind="waste">
      <section className="calculator" id="waste-lab">
        <p className="eyebrow">{oeText("LAB 02")}</p>
        <h2>{oeText("Waste Generation Calculator")}</h2>

        <ExpertProvenance id="waste" basis={wasteBasis}/>
        <div className="oe-parameter-grid">
          <EngineeringField id="population" label={oeText("Population (persons)")} help={formCopy.wastePopulation} state={populationValid?undefined:population.trim()?'invalid':'missing'}>
            <input id="population" aria-invalid={!populationValid} aria-describedby={populationValid?fieldDescriptionId('population'):fieldDescriptionId('population','invalid')+' oe-waste-result'} type="number" min="0" step="1" value={population} onChange={e=>setPopulation(e.target.value)}/>
          </EngineeringField>
          <EngineeringField id="waste-rate" label={oeText("Waste generation rate (kg/person/day)")} help={formCopy.wasteRate} state={wasteRateValid?undefined:wasteRate.trim()?'invalid':'missing'}>
            <LocalizedNumberInput id="waste-rate" aria-invalid={!wasteRateValid} aria-describedby={wasteRateValid?fieldDescriptionId('waste-rate'):fieldDescriptionId('waste-rate','invalid')+' oe-waste-result'} value={wasteRate} onValueChange={setWasteRate}/>
          </EngineeringField>
        </div>
        <LocalizedNumberHint />

        <div className="result" id="oe-waste-result" aria-live="polite">
          <small>{oeText("Daily municipal solid waste")}</small>

          <h2>
            {waste !== null && Number.isFinite(waste)
              ? `${waste.toLocaleString(oeLocale(), {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })} t/day`
              : oeText("Invalid input")}
          </h2>

          <p>{oeText("Q = Population × Waste Rate / 1000")}</p>
        </div>

        <details className="oe-parameter-history" data-oe-waste-history><summary>{formCopy.historical}</summary>
        <p className="lab-description">{formCopy.states.legacy}</p>
        <button type="button" data-oe-expert-reference="waste"
          onClick={() => {
            setPopulation("1990578")
            setWasteRate("1.1")
            setRecycling(30)
            setComposting(50)
            wasteBasis.select('historical',{population:'1990578',wasteRate:'1.1',recycling:30,composting:50})
          }}
        >{oeText("Load Sakarya 2060")}</button></details>

        <WasteAllocationPanel
          allocation={allocation}
          recycling={recycling}
          composting={composting}
          setRecycling={setRecycling}
          setComposting={setComposting}
        />



      </section>

      </CityLabGate></WorkspacePage>
      <WorkspacePage page="composition" hidden={view.hidden("composition")}><section className="calculator" id="waste-characterization" aria-label={oeText("Waste characterization")}>
        <WasteCharacterizationPanel totalWaste={connected?state.result.design.dailyGenerated:waste} />
      </section></WorkspacePage>

      <WorkspacePage page="fleet" hidden={view.hidden("fleet")}><FleetManager allocation={allocation} /></WorkspacePage>

      <WorkspacePage page="compost" hidden={view.hidden("compost")}><CompostLab allocation={allocation} /></WorkspacePage>

      <ConnectedLandfillGas hideLandfill={view.hidden("landfill")} hideGas={view.hidden("gas")} wasteSnapshot={allocation === null ? null : {
        population: p,
        wasteRate: r,
        recyclingFraction: recycling / 100,
        compostFractionOfResidual: composting / 100
      }} />

      <WorkspacePage page="mrf" hidden={view.hidden("mrf")}><MrfLabEntry /></WorkspacePage>
      <WorkspacePage page="ad" hidden={view.hidden("ad")}><AdLabEntry /></WorkspacePage>
      <WorkspacePage page="wte" hidden={view.hidden("wte")}><WteLabEntry /></WorkspacePage>
      <WorkspacePage page="water" hidden={view.hidden("water")}><WaterLabEntry /></WorkspacePage>
      <WorkspacePage page="academy" hidden={view.hidden("academy")}><Suspense fallback={<section className="oe-ac-loading" id="engineering-academy" role="status">{oeText("Loading…")}</section>}><EngineeringAcademy /></Suspense></WorkspacePage>

      <footer><span>OpenEnviro · {language === "tr" ? "Ücretsiz mühendislik yazılımı" : language === "de" ? "Kostenlose Ingenieursoftware" : "Free-to-use engineering software"} · <a href={`${import.meta.env.BASE_URL}license.txt`}>{language === "tr" ? "Kullanım ve haklar" : language === "de" ? "Nutzung und Rechte" : "Use and rights"}</a></span><a href="#oe-workspace-top">{t.back} ↑</a></footer>
      </div>
    </main>
  )
}

export default function App() {
  useOpenEnviroLanguage();

  return <CityProvider><DashboardProvider><AppContent /></DashboardProvider></CityProvider>
}
