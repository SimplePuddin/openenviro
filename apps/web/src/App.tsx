/* OE_M19_M20_BATCH */
import OfflineStatus from "./components/OfflineStatus"
import "./responsiveAccessibility.css"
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
import CityLabGate from "./components/CityLabGate"
import { useCityWorkspace } from "./components/cityContext"
import { dailyWaste } from "../../../packages/core/src/waste"
import { allocateWaste } from "../../../packages/core/src/wasteAllocation"

import PopulationLab from "./components/PopulationLab"
import WasteAllocationPanel from "./components/WasteAllocationPanel"
import WasteCharacterizationPanel from "./components/WasteCharacterizationPanel"
import FleetManager from "./components/FleetManager"
import CompostLab from "./components/CompostLab"
import ConnectedLandfillGas from "./components/ConnectedLandfillGas"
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

  const {state}=useCityWorkspace()
  const connected=state.mode==="connected"
  const [population, setPopulation] = useState("1990578")
  const [wasteRate, setWasteRate] = useState("1.1")
  const [recycling, setRecycling] = useState(30)
  const [composting, setComposting] = useState(50)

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
    <main className="container">
      <a className="oe-skip-link" href="#oe-engineering-labs" onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        if (focusNavigationTarget(document.getElementById("oe-engineering-labs"), window.matchMedia("(prefers-reduced-motion: reduce)").matches)) event.preventDefault()
      }}>{accessibilityCopy(language).skipLabs}</a>
      <header>
        <div className="brand">{oeText("OpenEnviro.")}</div>
        <span className="version">{language==="tr"?"Alfa önizleme":language==="de"?"Alpha-Vorschau":"Alpha preview"}</span>
        <LanguagePicker />
      </header>
      <OfflineStatus />
      <section className="hero">
        <p className="eyebrow">{oeText("OPEN-SOURCE ENGINEERING")}</p>

        <h1>{oeText("Simulate.")}<br />{oeText("Understand.")}<br />{oeText("Build sustainably.")}</h1>

        <p className="description">{oeText("An interactive environmental engineering simulation and education platform.")}</p>
      </section>

      <a className="oe-academy-link" href="#engineering-academy">{oeText("Explore Engineering Academy →")}</a>
      <CityDashboard />

      <h2 id="oe-engineering-labs" tabIndex={-1}>{oeText("Engineering Labs")}</h2>

      <nav className="modules" aria-labelledby="oe-engineering-labs">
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

      <CityLabGate kind="population">
      <PopulationLab
        onUsePopulation={value => {
          setPopulation(String(value))

          document
            .getElementById("waste-lab")
            ?.scrollIntoView({ behavior: preferredScrollBehavior(window.matchMedia("(prefers-reduced-motion: reduce)").matches) })
        }}
      />

      </CityLabGate>
      <CityLabGate kind="waste">
      <section className="calculator" id="waste-lab">
        <p className="eyebrow">{oeText("LAB 02")}</p>
        <h2>{oeText("Waste Generation Calculator")}</h2>

        <label htmlFor="population">{oeText("Population (persons)")}</label>

        <input
          id="population"
          aria-invalid={!populationValid}
          aria-describedby={!populationValid ? "oe-waste-result" : undefined}
          type="number"
          min="0"
          step="1"
          value={population}
          onChange={e => setPopulation(e.target.value)}
        />

        <label htmlFor="waste-rate">{oeText("Waste generation rate (kg/person/day)")}</label>

        <LocalizedNumberInput
          id="waste-rate"
          aria-invalid={!wasteRateValid}
          aria-describedby={!wasteRateValid ? "oe-waste-result" : undefined}
          value={wasteRate}
          onValueChange={setWasteRate}
        />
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

        <button
          onClick={() => {
            setPopulation("1990578")
            setWasteRate("1.1")
          }}
        >{oeText("Load Sakarya 2060")}</button>

        <WasteAllocationPanel
          allocation={allocation}
          recycling={recycling}
          composting={composting}
          setRecycling={setRecycling}
          setComposting={setComposting}
        />



      </section>

      </CityLabGate>
      <section className="calculator" aria-label={oeText("Waste characterization")}>
        <WasteCharacterizationPanel totalWaste={connected?state.result.design.dailyGenerated:waste} />
      </section>

      <FleetManager allocation={allocation} />

      <CompostLab allocation={allocation} />

      <ConnectedLandfillGas wasteSnapshot={allocation === null ? null : {
        population: p,
        wasteRate: r,
        recyclingFraction: recycling / 100,
        compostFractionOfResidual: composting / 100
      }} />

      <Suspense fallback={<section className="oe-ac-loading" id="engineering-academy" role="status">{oeText("Loading…")}</section>}><EngineeringAcademy /></Suspense>

      <footer>{oeText("OpenEnviro · Open-source environmental engineering")}</footer>
    </main>
  )
}

export default function App() {
  useOpenEnviroLanguage();

  return <CityProvider><DashboardProvider><AppContent /></DashboardProvider></CityProvider>
}
