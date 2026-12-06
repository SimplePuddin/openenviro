/* OE_M19_M20_BATCH */
import { chartCopy } from "../../../../packages/core/src/chartAccessibility"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import type { allocateWaste } from "../../../../packages/core/src/wasteAllocation"

type Props = {
  allocation: ReturnType<typeof allocateWaste> | null
  recycling: number
  composting: number
  setRecycling: (value: number) => void
  setComposting: (value: number) => void
}

export default function WasteAllocationPanel({
  allocation: result,
  recycling,
  composting,
  setRecycling,
  setComposting
}: Props) {
  const language=useOpenEnviroLanguage();


  if (result === null) {
    return (
      <p className="error-message">{oeText("Enter valid waste generation inputs to calculate waste allocation.")}</p>
    )
  }

  const totalWaste = result.totalWaste

  const format = (value: number) =>
    value.toLocaleString(oeLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })

  const percentage = (value: number) =>
    totalWaste > 0 ? value / totalWaste * 100 : 0

  const flows = [
    {
      name: "Recycling",
      mass: result.recycled,
      color: "var(--oe-c-60a5fa,#60a5fa)"
    },
    {
      name: "Composting",
      mass: result.compost,
      color: "var(--oe-c-83dba0,#83dba0)"
    },
    {
      name: "Landfill",
      mass: result.landfill,
      color: "var(--oe-c-d6a477,#d6a477)"
    }
  ]

  const balanced =
    Math.abs(result.massBalanceError) <=
    Math.max(0.000001, totalWaste * 1e-12)

  return (
    <div className="allocation-panel">
      <p className="eyebrow">{oeText("MASS FLOW ANALYSIS")}</p>
      <h2>{oeText("Waste Allocation")}</h2>

      <p className="lab-description">{oeText("Distribute municipal solid waste between recycling, composting and landfill.")}</p>

      <label htmlFor="recycling-rate">{oeText("Recycling rate: ")}{recycling}%
      </label>

      <input
        id="recycling-rate"
        type="range"
        min={0}
        max={100}
        step={1}
        value={recycling}
        onChange={event =>
          setRecycling(Number(event.target.value))
        }
      />

      <label htmlFor="composting-rate">{oeText("Composting fraction of residual waste:")}{" "}{composting}%
      </label>

      <input
        id="composting-rate"
        type="range"
        min={0}
        max={100}
        step={1}
        value={composting}
        onChange={event =>
          setComposting(Number(event.target.value))
        }
      />

      <div className="lab-grid">
        <div className="lab-stat">
          <small>{oeText("Total generated waste")}</small>
          <h3>{format(result.totalWaste)}</h3>
          <p>tonnes/day</p>
        </div>

        <div className="lab-stat">
          <small>{oeText("Residual after recycling")}</small>
          <h3>{format(result.residual)}</h3>
          <p>tonnes/day</p>
        </div>
      </div>

      <h3>{oeText("Waste distribution")}</h3>

      <div
        className="allocation-bar"
        role="img"
        aria-label={flows.map(flow =>
          `${oeText(flow.name)}: ${format(flow.mass)} t/day`
        ).join(", ")}
      >
        {flows.map(flow => (
          <div
            key={flow.name}
            style={{
              width: `${percentage(flow.mass)}%`,
              backgroundColor: flow.color
            }}
            title={`${flow.name}: ${format(flow.mass)} t/day`}
          />
        ))}
      </div>

      <div className="allocation-table-wrapper" role="region" tabIndex={0} aria-label={chartCopy(language,"waste")}>
        <table className="allocation-table">
          <caption>{chartCopy(language,"waste")}</caption>
          <thead>
            <tr>
              <th scope="col">{oeText("Destination")}</th>
              <th scope="col">{oeText("Mass (t/day)")}</th>
              <th scope="col">{oeText("Share of total")}</th>
            </tr>
          </thead>

          <tbody>
            {flows.map(flow => (
              <tr key={flow.name}>
                <th scope="row">
                  <span aria-hidden="true"
                    className="flow-dot"
                    style={{
                      backgroundColor: flow.color
                    }}
                  />
                  {oeText(flow.name)}
                </th>

                <td>{format(flow.mass)}</td>

                <td>
                  {totalWaste > 0
                    ? `${format(percentage(flow.mass))}%`
                    : "—"}
                </td>
              </tr>
            ))}

            <tr>
              <th scope="row">{oeText("Total")}</th>
              <td>{format(result.totalWaste)}</td>
              <td>{totalWaste > 0 ? "100%" : "—"}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p
        className={
          balanced ? "balance-ok" : "error-message"
        }
        aria-live="polite"
      >
        {balanced
          ? oeText("Mass balance conserved")
          : oeText("Mass balance error")}
        {" — "}
        {Math.abs(result.massBalanceError).toExponential(3)}
        {oeText(" t/day")}
      </p>

      <div className="formula-note">
        <h3>{oeText("Calculation logic")}</h3>
        <p>{oeText("Recycled = Total × Recycling fraction")}</p>
        <p>{oeText("Residual = Total − Recycled")}</p>
        <p>{oeText("Compost = Residual × Composting fraction")}</p>
        <p>{oeText("Landfill = Residual − Compost")}</p>
        <p>{oeText("Composting percentages apply to residual waste, not total generated waste.")}</p>
      </div>

      <button
        type="button"
        onClick={() => {
          setRecycling(30)
          setComposting(50)
        }}
      >{oeText("Reset allocation rates")}</button>
    </div>
  )
}
