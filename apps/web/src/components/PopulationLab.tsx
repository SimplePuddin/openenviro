
import { useState } from "react"
import PopulationChart from "./PopulationChart"
import { projectPopulation } from "../../../../packages/core/src/population"

type Props = {
    onUsePopulation: (population: number) => void
  }
  
  export default function PopulationLab({
    onUsePopulation
  }: Props) {
  const [targetYear, setTargetYear] = useState(2060)

  const firstYear = 2008
  const firstPopulation = 851292
  const baseYear = 2025
  const basePopulation = 1123693

  const result = projectPopulation(
    firstYear,
    firstPopulation,
    baseYear,
    basePopulation,
    targetYear
  )

  const format = (value: number) =>
    Math.round(value).toLocaleString("en-US")

  return (
    <section className="calculator" id="population-lab">
      <p className="eyebrow">LAB 01</p>
      <h2>Population Projection</h2>

      <p className="lab-description">
        Compare arithmetic and geometric population
        growth models using the Sakarya case study.
      </p>

      <div className="lab-grid">
        <div className="lab-stat">
          <small>Historical population ({firstYear})</small>
          <h3>{format(firstPopulation)}</h3>
        </div>

        <div className="lab-stat">
          <small>Base population ({baseYear})</small>
          <h3>{format(basePopulation)}</h3>
        </div>
      </div>

      <label htmlFor="target-year">
        Projection year: {targetYear}
      </label>

      <input
        id="target-year"
        type="range"
        min={baseYear}
        max={2100}
        step={1}
        value={targetYear}
        onChange={(event) =>
          setTargetYear(Number(event.target.value))
        }
      />

      <div className="lab-grid" aria-live="polite">
        <div className="lab-stat">
          <small>Arithmetic projection</small>
          <h3>{format(result.arithmetic)}</h3>
          <p>persons</p>
          <p>
            +{result.arithmeticGrowth.toFixed(2)}
            {" persons/year"}
          </p>
        </div>

        <div className="lab-stat">
          <small>Geometric projection</small>
          <h3>{format(result.geometric)}</h3>
          <p>persons</p>
          <p>
            {(result.geometricGrowth * 100).toFixed(5)}
            {"% annual growth"}
          </p>
        </div>
      </div>
      <PopulationChart
  firstYear={firstYear}
  firstPopulation={firstPopulation}
  baseYear={baseYear}
  basePopulation={basePopulation}
  targetYear={targetYear}
  endYear={2100}
/>
      <div className="formula-note">
        <h3>Mathematical models</h3>
        <p>Arithmetic: P = P₀ + K × t</p>
        <p>Geometric: P = P₀ × (1 + r)ᵗ</p>
        <p>
          Arithmetic growth adds a constant number
          of people each year. Geometric growth
          applies a constant annual percentage.
        </p>
      </div>

      <div className="lab-actions">
  <button
    onClick={() =>
      onUsePopulation(Math.round(result.arithmetic))
    }
  >
    Use Arithmetic Population
  </button>

  <button
    onClick={() =>
      onUsePopulation(Math.round(result.geometric))
    }
  >
    Use Geometric Population
  </button>
</div>

      <button onClick={() => setTargetYear(2060)}>
        Reset Sakarya scenario
      </button>
    </section>
  )
}
