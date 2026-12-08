/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useState } from "react"
import { projectPopulation } from "../../../../packages/core/src/population"
import PopulationChart from "./PopulationChart"
import PopulationCsvImport from "./PopulationCsvImport"
import { syntheticPopulationDraft } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"

type Props = {
  onUsePopulation: (population: number) => void
}

const sakarya = {
  city: "Sakarya",
  firstYear: "2008",
  firstPopulation: "851292",
  baseYear: "2025",
  basePopulation: "1123693",
  endYear: "2100"
}

export default function PopulationLab({
  onUsePopulation
}: Props) {
  useOpenEnviroLanguage();

  const [draft, setDraft] = useState(syntheticPopulationDraft)
  const [scenario, setScenario] = useState(syntheticPopulationDraft)
  const [targetYear, setTargetYear] = useState(2050)
  const basis=useExpertProvenance({draft,scenario,targetYear})
  const [error, setError] = useState("")
  const [csvReset, setCsvReset] = useState(0) // M18.02 CSV import

  const firstYear = Number(scenario.firstYear)
  const firstPopulation = Number(scenario.firstPopulation)
  const baseYear = Number(scenario.baseYear)
  const basePopulation = Number(scenario.basePopulation)
  const endYear = Number(scenario.endYear)

  const result = projectPopulation(
    firstYear,
    firstPopulation,
    baseYear,
    basePopulation,
    targetYear
  )

  const format = (value: number) =>
    Math.round(value).toLocaleString(oeLocale())

  function applyScenario() {
    try {
      if (Object.values(draft).some(v => !v.trim())) {
        throw new Error("Please complete all fields.")
      }

      const fy = Number(draft.firstYear)
      const fp = Number(draft.firstPopulation)
      const by = Number(draft.baseYear)
      const bp = Number(draft.basePopulation)
      const ey = Number(draft.endYear)

      if (
        ![fy, fp, by, bp, ey].every(Number.isSafeInteger) ||
        fy < 1 || ey > 9999 ||
        by <= fy ||
        ey <= by ||
        fp <= 0 ||
        bp <= 0
      ) {
        throw new Error(
          "Check population values and chronological order."
        )
      }

      if (ey - by > 100) {
        throw new Error(
          "The projection horizon cannot exceed 100 years."
        )
      }

      const final = projectPopulation(
        fy, fp, by, bp, ey
      )

      if (
        !Number.isSafeInteger(Math.round(final.arithmetic)) ||
        !Number.isSafeInteger(Math.round(final.geometric))
      ) {
        throw new Error("Population exceeds model limits.")
      }

      setScenario({ ...draft, city: draft.city.trim() })

      setTargetYear(previous =>
        Math.min(ey, Math.max(by, previous))
      )

      setError("")
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message + " Check the inputs or shorten the horizon."
          : "Invalid scenario."
      )
    }
  }

  function resetScenario() {
    setCsvReset(previous => previous + 1)
    setDraft(sakarya)
    setScenario(sakarya)
    setTargetYear(2060)
    basis.select('historical',{draft:sakarya,scenario:sakarya,targetYear:2060})
    setError("")
  }

  const fields = [
    { key: "firstYear", label: "Historical year" },
    { key: "firstPopulation", label: "Historical population" },
    { key: "baseYear", label: "Base year" },
    { key: "basePopulation", label: "Base population" },
    { key: "endYear", label: "Projection end year" }
  ] as const

  return (
    <section className="calculator" id="population-lab">
      <p className="eyebrow">{oeText("LAB 01")}</p>
      <h2>{oeText("Population Projection")}</h2>
      <ExpertProvenance id="population" basis={basis}/>

      <p className="lab-description">{oeText("Create your own city scenario and compare population growth models.")}</p>

      <PopulationCsvImport key={csvReset} endYear={draft.endYear} onCopy={fields => { setDraft(previous => ({ ...previous, ...fields })); setError("") }} />

      <form
        noValidate
        onSubmit={event => {
          event.preventDefault()
          applyScenario()
        }}
      >
        <label htmlFor="city-name">{oeText("City name")}</label>
        <input
          id="city-name"
          type="text"
          value={draft.city}
          onChange={event =>
            setDraft(previous => ({
              ...previous,
              city: event.target.value
            }))
          }
        />

        <div className="lab-grid">
          {fields.map(field => (
            <div key={field.key}>
              <label htmlFor={field.key}>
                {oeText(field.label)}
              </label>

              <input
                id={field.key}
                type="number"
                min="1"
                step="1"
                value={draft[field.key]}
                onChange={event =>
                  setDraft(previous => ({
                    ...previous,
                    [field.key]: event.target.value
                  }))
                }
              />
            </div>
          ))}
        </div>

        <div className="lab-actions">
          <button type="submit">{oeText("Apply scenario")}</button>

          <button type="button" data-oe-expert-reference="population" onClick={resetScenario}>{oeText("Load Sakarya")}</button>
        </div>

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
      </form>

      <h2>{scenario.city}{oeText(" — Projection Results")}</h2>

      <label htmlFor="target-year">{oeText("Projection year: ")}{targetYear}
      </label>

      <input
        id="target-year"
        type="range"
        min={baseYear}
        max={endYear}
        step={1}
        value={targetYear}
        onChange={event =>
          setTargetYear(Number(event.target.value))
        }
      />

      <div className="lab-grid" aria-live="polite">
        <div className="lab-stat">
          <small>{oeText("Arithmetic projection")}</small>
          <h3>{format(result.arithmetic)}</h3>
          <p>{oeText("persons")}</p>
          <p>
            {result.arithmeticGrowth.toFixed(2)}
            {oeText(" persons/year")}
          </p>

          <button onClick={() =>
            onUsePopulation(Math.round(result.arithmetic))
          }>{oeText("Use population")}</button>
        </div>

        <div className="lab-stat">
          <small>{oeText("Geometric projection")}</small>
          <h3>{format(result.geometric)}</h3>
          <p>{oeText("persons")}</p>
          <p>
            {(result.geometricGrowth * 100).toFixed(5)}
            {oeText("% annual growth")}
          </p>

          <button onClick={() =>
            onUsePopulation(Math.round(result.geometric))
          }>{oeText("Use population")}</button>
        </div>
      </div>

      <PopulationChart
        firstYear={firstYear}
        firstPopulation={firstPopulation}
        baseYear={baseYear}
        basePopulation={basePopulation}
        targetYear={targetYear}
        endYear={endYear}
      />

      <div className="formula-note">
        <h3>{oeText("Mathematical models")}</h3>
        <p>{oeText("Arithmetic: P = P₀ + K × t")}</p>
        <p>{oeText("Geometric: P = P₀ × (1 + r)ᵗ")}</p>
        <p>{oeText("Arithmetic growth adds a constant number of people each year. Geometric growth applies a constant annual percentage.")}</p>
        <p>{oeText("These projections are mathematical scenarios, not guaranteed demographic forecasts.")}</p>
      </div>
    </section>
  )
}
