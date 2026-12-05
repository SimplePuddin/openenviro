
import { useState } from "react"
import { dailyWaste } from "../../../packages/core/src/waste"

import PopulationLab from "./components/PopulationLab"
import WasteAllocationPanel from "./components/WasteAllocationPanel"
import WasteCharacterizationPanel from "./components/WasteCharacterizationPanel"
import FleetManager from "./components/FleetManager"

const modules = [
  { id: "01", name: "Population Lab", description: "Population projection models" },
  { id: "02", name: "Waste Lab", description: "Waste generation and characterization" },
  { id: "03", name: "Fleet Manager", description: "Waste collection and transportation" },
  { id: "04", name: "Compost Lab", description: "Moisture, C/N ratio and aeration" },
  { id: "05", name: "Landfill Builder", description: "Capacity and landfill geometry" },
  { id: "06", name: "Gas Simulator", description: "Methane and landfill gas production" },
]

function App() {
  const [population, setPopulation] = useState("1990578")
  const [wasteRate, setWasteRate] = useState("1.1")

  const p = Number(population)
  const r = Number(wasteRate)

  const valid =
    population.trim() !== "" &&
    wasteRate.trim() !== "" &&
    Number.isSafeInteger(p) &&
    Number.isFinite(r) &&
    p >= 0 &&
    r >= 0

  const waste = valid ? dailyWaste(p, r) : null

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

      <h2>Engineering Labs</h2>

      <section className="modules">
        {modules.map(module => (
          <article className="module" key={module.id}>
            <span className="number">{module.id}</span>
            <h3>{module.name}</h3>
            <p>{module.description}</p>

            {module.id === "01" ? (
              <a href="#population-lab">
                Open simulator →
              </a>
            ) : module.id === "02" ? (
              <a href="#waste-lab">
                Open calculator →
              </a>
            ) : module.id === "03" ? (
              <a href="#fleet-lab">
                Open fleet simulator →
              </a>
            ) : (
              <small>Planned module</small>
            )}
          </article>
        ))}
      </section>

      <PopulationLab
        onUsePopulation={value => {
          setPopulation(String(value))

          document
            .getElementById("waste-lab")
            ?.scrollIntoView({ behavior: "smooth" })
        }}
      />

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

        <WasteAllocationPanel totalWaste={waste} />

        <WasteCharacterizationPanel totalWaste={waste} />

      </section>

      <FleetManager />

      <footer>
        OpenEnviro · Open-source environmental engineering
      </footer>
    </main>
  )
}

export default App
