
import { useState } from "react"
import { allocateWaste } from "../../../../packages/core/src/wasteAllocation"

type Props = {
  totalWaste: number | null
}

export default function WasteAllocationPanel({
  totalWaste
}: Props) {
  const [recycling, setRecycling] = useState(30)
  const [composting, setComposting] = useState(50)

  if (
    totalWaste === null ||
    !Number.isFinite(totalWaste) ||
    totalWaste < 0
  ) {
    return (
      <p className="error-message">
        Enter valid waste generation inputs
        to calculate waste allocation.
      </p>
    )
  }

  const result = allocateWaste(
    totalWaste,
    recycling / 100,
    composting / 100
  )

  const format = (value: number) =>
    value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })

  const percentage = (value: number) =>
    totalWaste > 0 ? value / totalWaste * 100 : 0

  const flows = [
    {
      name: "Recycling",
      mass: result.recycled,
      color: "#60a5fa"
    },
    {
      name: "Composting",
      mass: result.compost,
      color: "#83dba0"
    },
    {
      name: "Landfill",
      mass: result.landfill,
      color: "#d6a477"
    }
  ]

  const balanced =
    Math.abs(result.massBalanceError) <=
    Math.max(0.000001, totalWaste * 1e-12)

  return (
    <div className="allocation-panel">
      <p className="eyebrow">MASS FLOW ANALYSIS</p>
      <h2>Waste Allocation</h2>

      <p className="lab-description">
        Distribute municipal solid waste between
        recycling, composting and landfill.
      </p>

      <label htmlFor="recycling-rate">
        Recycling rate: {recycling}%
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

      <label htmlFor="composting-rate">
        Composting fraction of residual waste:
        {" "}{composting}%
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
          <small>Total generated waste</small>
          <h3>{format(result.totalWaste)}</h3>
          <p>tonnes/day</p>
        </div>

        <div className="lab-stat">
          <small>Residual after recycling</small>
          <h3>{format(result.residual)}</h3>
          <p>tonnes/day</p>
        </div>
      </div>

      <h3>Waste distribution</h3>

      <div
        className="allocation-bar"
        role="img"
        aria-label={flows.map(flow =>
          `${flow.name}: ${format(flow.mass)} tonnes per day`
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

      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead>
            <tr>
              <th>Destination</th>
              <th>Mass (t/day)</th>
              <th>Share of total</th>
            </tr>
          </thead>

          <tbody>
            {flows.map(flow => (
              <tr key={flow.name}>
                <td>
                  <span
                    className="flow-dot"
                    style={{
                      backgroundColor: flow.color
                    }}
                  />
                  {flow.name}
                </td>

                <td>{format(flow.mass)}</td>

                <td>
                  {totalWaste > 0
                    ? `${percentage(flow.mass).toFixed(2)}%`
                    : "—"}
                </td>
              </tr>
            ))}

            <tr>
              <th>Total</th>
              <th>{format(result.totalWaste)}</th>
              <th>{totalWaste > 0 ? "100%" : "—"}</th>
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
          ? "Mass balance conserved"
          : "Mass balance error"}
        {" — "}
        {Math.abs(result.massBalanceError).toExponential(3)}
        {" t/day"}
      </p>

      <div className="formula-note">
        <h3>Calculation logic</h3>
        <p>Recycled = Total × Recycling fraction</p>
        <p>Residual = Total − Recycled</p>
        <p>Compost = Residual × Composting fraction</p>
        <p>Landfill = Residual − Compost</p>
        <p>
          Composting percentages apply to residual
          waste, not total generated waste.
        </p>
      </div>

      <button
        type="button"
        onClick={() => {
          setRecycling(30)
          setComposting(50)
        }}
      >
        Reset allocation rates
      </button>
    </div>
  )
}
