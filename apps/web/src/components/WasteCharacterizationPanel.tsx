/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useState } from "react"
import { characterizeWaste } from "../../../../packages/core/src/wasteCharacterization"
import ElementalCompositionPanel from "./ElementalCompositionPanel"
import BiodegradabilityPanel from "./BiodegradabilityPanel"
import { syntheticCompositionDraft } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"

type Props = {
  totalWaste: number | null
}

const sakaryaComposition = [
  {
    name: "Paper and cardboard",
    share: "14.5",
    moisture: (1.5 / 14.5 * 100).toFixed(6)
  },
  {
    name: "Metal",
    share: "3",
    moisture: (0.2 / 3 * 100).toFixed(6)
  },
  {
    name: "Glass",
    share: "4.5",
    moisture: (0.1 / 4.5 * 100).toFixed(6)
  },
  {
    name: "Plastic",
    share: "12",
    moisture: (0.5 / 12 * 100).toFixed(6)
  },
  {
    name: "Food",
    share: "52",
    moisture: (38 / 52 * 100).toFixed(6)
  },
  {
    name: "Ash and others",
    share: "14",
    moisture: "25"
  }
]

export default function WasteCharacterizationPanel({
  totalWaste
}: Props) {
  useOpenEnviroLanguage();

  const [components, setComponents] =
    useState(syntheticCompositionDraft)
  const basis=useExpertProvenance(components)

  function updateComponent(
    index: number,
    field: "share" | "moisture",
    value: string
  ) {
    setComponents(previous =>
      previous.map((component, i) =>
        i === index
          ? { ...component, [field]: value }
          : component
      )
    )
  }

  const format = (value: number) =>
    value.toLocaleString(oeLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })

  const compositionSum = components.reduce(
    (sum, component) => sum + Number(component.share),
    0
  )

  let result: ReturnType<typeof characterizeWaste> | null = null
  let error = ""

  try {
    if (
      totalWaste === null ||
      !Number.isFinite(totalWaste) ||
      totalWaste < 0
    ) {
      throw new Error(
        "Enter valid waste generation inputs."
      )
    }

    if (
      components.some(component =>
        !component.share.trim() ||
        !component.moisture.trim()
      )
    ) {
      throw new Error("Complete all composition fields.")
    }

    result = characterizeWaste(
      totalWaste,
      components.map(component => ({
        name: component.name,
        fraction: Number(component.share) / 100,
        moistureFraction:
          Number(component.moisture) / 100
      }))
    )
  } catch (err) {
    error = err instanceof Error
      ? err.message
      : "Invalid composition."
  }

  return (
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("PHYSICAL CHARACTERIZATION")}</p>

      <h2>{oeText("Waste Characterization")}</h2>
      <ExpertProvenance id="composition" basis={basis} linked/>

      <p className="lab-description">{oeText("Define the composition and moisture content of raw municipal solid waste.")}</p>

      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead>
            <tr>
              <th>{oeText("Component")}</th>
              <th>{oeText("Share (%)")}</th>
              <th>{oeText("Moisture (%)")}</th>
            </tr>
          </thead>

          <tbody>
            {components.map((component, index) => (
              <tr key={component.name}>
                <td>{oeText(component.name)}</td>

                <td>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    aria-label={`${component.name} share`}
                    style={{ minWidth: "100px", maxWidth: "140px" }}
                    value={component.share}
                    onChange={event =>
                      updateComponent(
                        index,
                        "share",
                        event.target.value
                      )
                    }
                  />
                </td>

                <td>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    aria-label={`${component.name} moisture`}
                    style={{ minWidth: "100px", maxWidth: "140px" }}
                    value={component.moisture}
                    onChange={event =>
                      updateComponent(
                        index,
                        "moisture",
                        event.target.value
                      )
                    }
                  />
                </td>
              </tr>
            ))}

            <tr>
              <th>Total composition</th>
              <th>{format(compositionSum)}%</th>
              <th>—</th>
            </tr>
          </tbody>
        </table>
      </div>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <div
            className="allocation-bar"
            role="img"
            aria-label="Water and dry matter distribution"
          >
            <div style={{
              width: `${result.moistureFraction * 100}%`,
              backgroundColor: "var(--oe-c-60a5fa,#60a5fa)"
            }} />

            <div style={{
              width: `${result.dryFraction * 100}%`,
              backgroundColor: "var(--oe-c-83dba0,#83dba0)"
            }} />
          </div>

          <div className="lab-grid" aria-live="polite">
            <div className="lab-stat">
              <small>Moisture content</small>
              <h3 style={{ color: "var(--oe-c-60a5fa,#60a5fa)" }}>
                {format(result.moistureFraction * 100)}%
              </h3>
              <p>{format(result.totalWater)}{oeText(" t/day")}</p>
            </div>

            <div className="lab-stat">
              <small>Dry matter</small>
              <h3>
                {format(result.dryFraction * 100)}%
              </h3>
              <p>{format(result.totalDry)}{oeText(" t/day")}</p>
            </div>
          </div>

          <h3>Component Mass Balance</h3>

          <div className="allocation-table-wrapper">
            <table className="allocation-table">
              <thead>
                <tr>
                  <th>{oeText("Component")}</th>
                  <th>Wet mass</th>
                  <th>Water</th>
                  <th>{oeText("Dry mass")}</th>
                </tr>
              </thead>

              <tbody>
                {result.components.map(component => (
                  <tr key={component.name}>
                    <td>{oeText(component.name)}</td>
                    <td>{format(component.wetMass)}</td>
                    <td>{format(component.waterMass)}</td>
                    <td>{format(component.dryMass)}</td>
                  </tr>
                ))}

                <tr>
                  <th>{oeText("Total")}</th>
                  <th>{format(result.totalWaste)}</th>
                  <th>{format(result.totalWater)}</th>
                  <th>{format(result.totalDry)}</th>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="lab-description">
            All masses are expressed in tonnes/day.
          </p>

          <p className={
            Math.abs(result.massBalanceError) <=
              Math.max(0.000001, result.totalWaste * 1e-12)
              ? "balance-ok"
              : "error-message"
          }>
            Physical mass balance error:{" "}
            {Math.abs(
              result.massBalanceError
            ).toExponential(3)}{oeText(" t/day")}</p>
        </>
      )}

<ElementalCompositionPanel
  components={result?.components ?? null}
/>

<BiodegradabilityPanel
  components={result?.components ?? null}
/>

      <div className="formula-note">
        <h3>{oeText("Calculation logic")}</h3>
        <p>Wet mass = Total waste × Component fraction</p>
        <p>Water mass = Wet mass × Moisture fraction</p>
        <p>Dry mass = Wet mass − Water mass</p>
        <p>
          Moisture is expressed on a wet-mass basis.
          Component shares must sum to 100%.
        </p>
        <p>
          The Sakarya composition is an illustrative
          engineering case study, not a universal
          measured waste composition.
        </p>
      </div>

      <button
        type="button"
        data-oe-expert-reference="composition"
        onClick={() => {setComponents(sakaryaComposition);basis.select('historical',sakaryaComposition)}}
      >
        Load Sakarya composition
      </button>
    </div>
  )
}
