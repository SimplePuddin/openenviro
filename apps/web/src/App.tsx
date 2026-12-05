
import { useState } from "react"
import EngineeringAcademy from "./components/EngineeringAcademy"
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

const modules = [
  { id: "01", name: "Population Lab", description: "Population projection models" },
  { id: "02", name: "Waste Lab", description: "Waste generation and characterization" },
  { id: "03", name: "Fleet Manager", description: "Waste collection and transportation" },
  { id: "04", name: "Compost Lab", description: "Moisture, C/N ratio and aeration" },
  { id: "05", name: "Landfill Builder", description: "Capacity and landfill geometry" },
  { id: "06", name: "Gas Simulator", description: "Methane and landfill gas production" },
]

function AppContent() {
  const {state}=useCityWorkspace()
  const connected=state.mode==="connected"
  const [population, setPopulation] = useState("1990578")
  const [wasteRate, setWasteRate] = useState("1.1")
  const [recycling, setRecycling] = useState(30)
  const [composting, setComposting] = useState(50)

  const p = Number(population)
  const r = Number(wasteRate)

  const valid =
    population.trim() !== "" &&
    wasteRate.trim() !== "" &&
    Number.isSafeInteger(p) &&
    Number.isFinite(r) &&
    p >= 0 &&
    r >= 0

  const calculatedWaste = valid ? dailyWaste(p, r) : null
  const waste = calculatedWaste !== null && Number.isFinite(calculatedWaste)
    ? calculatedWaste
    : null
  const allocation = waste === null
    ? null
    : allocateWaste(waste, recycling / 100, composting / 100)

  return (
    <main className="container">
      <header>
        <div className="brand">OpenEnviro.</div>
        <span className="version">v0.1.0 — Early Preview</span>
      </header>

      <section className="hero">
        <p className="eyebrow">OPEN-SOURCE ENGINEERING</p>

        <h1>
          Simulate.<br />
          Understand.<br />
          Build sustainably.
        </h1>

        <p className="description">
          An interactive environmental engineering
          simulation and education platform.
        </p>
      </section>

      <a className="oe-academy-link" href="#engineering-academy">Explore Engineering Academy →</a>
      <CityDashboard />

      <h2>Engineering Labs</h2>

      <section className="modules">
        {modules.map(module => (
          <article className="module" key={module.id}>
            <span className="number">{module.id}</span>
            <h3>{module.name}</h3>
            <p>{module.description}</p>

            {module.id === "01" ? (
              <a href={connected?"#city-population-lab":"#population-lab"}>
                Open simulator →
              </a>
            ) : module.id === "02" ? (
              <a href={connected?"#city-waste-lab":"#waste-lab"}>
                Open calculator →
              </a>
            ) : module.id === "03" ? (
              <a href="#fleet-lab">
                Open fleet simulator →
              </a>
            ) : module.id === "04" ? (
              <a href="#compost-lab">
                Open compost simulator →
              </a>
            ) : module.id === "05" ? (
              <a href="#landfill-lab">
                Open landfill builder →
              </a>
            ) : module.id === "06" ? (
              <a href="#gas-lab">
                Open gas simulator →
              </a>
            ) : (
              <small>Planned module</small>
            )}
          </article>
        ))}
      </section>

      <CityLabGate kind="population">
      <PopulationLab
        onUsePopulation={value => {
          setPopulation(String(value))

          document
            .getElementById("waste-lab")
            ?.scrollIntoView({ behavior: "smooth" })
        }}
      />

      </CityLabGate>
      <CityLabGate kind="waste">
      <section className="calculator" id="waste-lab">
        <p className="eyebrow">LAB 02</p>
        <h2>Waste Generation Calculator</h2>

        <label htmlFor="population">
          Population (persons)
        </label>

        <input
          id="population"
          type="number"
          min="0"
          step="1"
          value={population}
          onChange={e => setPopulation(e.target.value)}
        />

        <label htmlFor="waste-rate">
          Waste generation rate (kg/person/day)
        </label>

        <input
          id="waste-rate"
          type="number"
          min="0"
          step="0.01"
          value={wasteRate}
          onChange={e => setWasteRate(e.target.value)}
        />

        <div className="result" aria-live="polite">
          <small>Daily municipal solid waste</small>

          <h2>
            {waste !== null && Number.isFinite(waste)
              ? `${waste.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })} t/day`
              : "Invalid input"}
          </h2>

          <p>Q = Population × Waste Rate / 1000</p>
        </div>

        <button
          onClick={() => {
            setPopulation("1990578")
            setWasteRate("1.1")
          }}
        >
          Load Sakarya 2060
        </button>

        <WasteAllocationPanel
          allocation={allocation}
          recycling={recycling}
          composting={composting}
          setRecycling={setRecycling}
          setComposting={setComposting}
        />



      </section>

      </CityLabGate>
      <section className="calculator" aria-label="Waste characterization">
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

      <EngineeringAcademy />

      <footer>
        OpenEnviro · Open-source environmental engineering
      </footer>
    </main>
  )
}

export default function App() {
  return <CityProvider><DashboardProvider><AppContent /></DashboardProvider></CityProvider>
}
