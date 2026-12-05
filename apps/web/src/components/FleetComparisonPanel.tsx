import { useState } from "react"
import { useDashboardReport } from "./dashboardContext"
import { fleetDashboardReport } from "../../../../packages/core/src/cityDashboard"
import { useCityWorkspace } from "./cityContext"
import { cityConnections } from "../../../../packages/core/src/cityWorkspace"
import FleetEconomicsPanel from "./FleetEconomicsPanel"
import { resolveFleetServiceLoad } from "../../../../packages/core/src/fleetServiceLoad"
import type { FleetLoadSnapshot, FleetLoadSource } from "../../../../packages/core/src/fleetServiceLoad"
import {
  compareFleetNetwork,
  SAKARYA_FLEET_ZONES,
  SAKARYA_SERVICE_LOAD,
  SAKARYA_FLEET_ASSUMPTIONS
} from "../../../../packages/core/src/fleetComparison"

type ZoneDraft = {
  id: number
  name: string
  share: string
  collectionKm: string
  transferKm: string
}

function initialZones(): ZoneDraft[] {
  return SAKARYA_FLEET_ZONES.map((zone, index) => ({
    id: index + 1,
    name: zone.name,
    share: String(zone.share * 100),
    collectionKm: String(zone.collectionKm),
    transferKm: zone.transferKm === null ? "" : String(zone.transferKm)
  }))
}

const operatingDefaults = {
  shift: "8",
  offRoute: "15",
  hcsPayload: "4",
  scsVolume: "20",
  scsPayload: "10",
  transferPayload: "20"
}

type OperatingKey = keyof typeof operatingDefaults

const operatingFields: [OperatingKey, string][] = [
  ["shift", "Working shift (h)"],
  ["offRoute", "Off-route factor (%)"],
  ["hcsPayload", "HCS nominal payload (t)"],
  ["scsVolume", "SCS body volume (m³)"],
  ["scsPayload", "SCS maximum payload (t)"],
  ["transferPayload", "Transfer nominal payload (t)"]
]

function numberInput(value: string, name: string) {
  if (!value.trim() || !Number.isFinite(Number(value))) {
    throw new RangeError(`Enter a valid ${name}.`)
  }
  return Number(value)
}

function format(value: number | null, digits = 2) {
  return value === null ? "—" : value.toLocaleString("en-US", {
    maximumFractionDigits: digits
  })
}

export default function FleetComparisonPanel({ allocation: independentAllocation }: {
  allocation: FleetLoadSnapshot | null
}) {
  const {state}=useCityWorkspace()
  const connected=state.mode==="connected"
  const [localSource, setSource] = useState<FleetLoadSource>("manual")
  const source:FleetLoadSource=connected?"generated":localSource
  const allocation=connected?cityConnections(state)!.fleet:independentAllocation
  const [load, setLoad] = useState(String(SAKARYA_SERVICE_LOAD))
  const [zones, setZones] = useState(initialZones)
  const [operating, setOperating] = useState(operatingDefaults)

  function reset() {
    setSource("manual")
    setLoad(String(SAKARYA_SERVICE_LOAD))
    setZones(initialZones())
    setOperating(operatingDefaults)
  }

  function updateZone(id: number, field: Exclude<keyof ZoneDraft, "id">, value: string) {
    setZones(old => old.map(z => z.id === id ? { ...z, [field]: value } : z))
  }

  function addZone() {
    setZones(old => {
      if (old.length >= 30) return old
      const id = Math.max(0, ...old.map(z => z.id)) + 1
      return [...old, {
        id, name: `Zone ${id}`, share: "0", collectionKm: "20", transferKm: ""
      }]
    })
  }

  let result: ReturnType<typeof compareFleetNetwork> | null = null
  let error = ""
  const shareTotal = zones.reduce((sum, z) => sum + Number(z.share), 0)

  try {
    const n = (key: OperatingKey) => numberInput(operating[key], key)
    const shift = { shiftHours: n("shift"), offRouteFraction: n("offRoute") / 100 }
    const assumptions = {
      hcs: { ...SAKARYA_FLEET_ASSUMPTIONS.hcs, ...shift, nominalPayload: n("hcsPayload") },
      scs: { ...SAKARYA_FLEET_ASSUMPTIONS.scs, ...shift, vehicleVolume: n("scsVolume"), maxPayload: n("scsPayload") },
      transfer: { ...SAKARYA_FLEET_ASSUMPTIONS.transfer, ...shift, nominalPayload: n("transferPayload") }
    }
    result = compareFleetNetwork(
      resolveFleetServiceLoad(source, load, allocation),
      zones.map(z => ({
        name: z.name,
        share: numberInput(z.share, "zone share") / 100,
        collectionKm: numberInput(z.collectionKm, "collection distance"),
        transferKm: z.transferKm.trim() ? numberInput(z.transferKm, "transfer distance") : null
      })),
      assumptions
    )
  } catch (err) {
    error = err instanceof Error ? err.message : "Invalid network inputs."
  }

  useDashboardReport(fleetDashboardReport(result,error))

  const metrics = result ? [
    { label: "Collection vehicles", hcs: result.hcs.collection.vehicles, scs: result.scs.collection.vehicles },
    { label: "Transfer vehicles", hcs: result.hcs.transfer.vehicles, scs: result.scs.transfer.vehicles },
    { label: "Total vehicles", hcs: result.hcs.total.vehicles, scs: result.scs.total.vehicles },
    { label: "Collection trips/day", hcs: result.hcs.collection.trips, scs: result.scs.collection.trips },
    { label: "Transfer trips/day", hcs: result.hcs.transfer.trips, scs: result.scs.transfer.trips },
    { label: "Total trips/day", hcs: result.hcs.total.trips, scs: result.scs.total.trips },
    { label: "Collection km/day", hcs: result.hcs.collection.routeKm, scs: result.scs.collection.routeKm },
    { label: "Transfer km/day", hcs: result.hcs.transfer.routeKm, scs: result.scs.transfer.routeKm },
    { label: "Total km/day", hcs: result.hcs.total.routeKm, scs: result.scs.total.routeKm }
  ] : []

  return (
    <div className="allocation-panel" id="fleet-comparison">
      <p className="eyebrow">NETWORK ANALYSIS</p>
      <h2>Fleet Comparison Dashboard</h2>
      <p className="lab-description">
        Compare HCS and SCS for the same collection and transfer network.
        Enter the waste load that actually requires this service, not necessarily all generated waste.
      </p>
      {connected&&<p className="formula-note">Connected City: total generated waste in {state.result.design.year}. Local zone and vehicle assumptions remain editable.</p>}
      <label htmlFor="network-source">Waste load source</label>
      <select id="network-source" value={source} disabled={connected}
        onChange={e => setSource(e.target.value as FleetLoadSource)}
        style={{ padding: "10px", background: "#101914", color: "#e7eee9", border: "1px solid #45614f", borderRadius: "6px", font: "inherit", maxWidth: "100%" }}>
        <option value="manual">Manual input</option>
        <option value="generated">{connected?"Connected City - total generated waste":"Waste Lab - total generated waste"}</option>
        <option value="residual">Waste Lab - residual after recycling</option>
      </select>
      {source === "manual" ? (
        <>
          <label htmlFor="network-load">Daily service load (t/day)</label>
          <input id="network-load" type="number" min="0" step="any" value={load}
            onChange={e => setLoad(e.target.value)} />
        </>
      ) : (
        <div className="formula-note" aria-live="polite">
          <h3>Linked daily service load</h3>
          <p>{format(allocation === null ? null : source === "generated" ? allocation.totalWaste : allocation.residual)} t/day</p>
          <p>Updates automatically when {connected?"the committed city scenario":"Waste Lab inputs"} changes. Zone shares, distances and vehicle settings remain unchanged.</p>
          <p>{source === "residual"
            ? "Assumes separately recovered recyclables do not enter this collection network. The residual includes both compost and landfill allocations."
            : "Assumes all generated waste is assigned to this network. Separate recycling routes are not modeled."}</p>
          <a href={connected?"#city-scenario":"#waste-lab"}>{connected?"Edit central city scenario":"Edit Waste Lab inputs"}</a>
        </div>
      )}

      <h3>Service Zones</h3>
      <p className="lab-description">
        All distances are one-way. Leave the transfer distance blank for direct delivery.
        Zone shares must add up to 100%. Use decimal percentages if needed.
      </p>
      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead><tr>
            <th>Zone</th><th>Share (%)</th><th>Collection (km)</th><th>Transfer (km)</th><th>Action</th>
          </tr></thead>
          <tbody>
            {zones.map(z => (
              <tr key={z.id}>
                <td><input aria-label={`Zone ${z.id} name`} value={z.name}
                  style={{ minWidth: "145px" }} onChange={e => updateZone(z.id, "name", e.target.value)} /></td>
                {(["share", "collectionKm", "transferKm"] as const).map(field => (
                  <td key={field}>
                    <input type="number" min="0" step="any" aria-label={`Zone ${z.id} ${field}`}
                      placeholder={field === "transferKm" ? "Direct" : undefined}
                      style={{ minWidth: "90px" }} value={z[field]}
                      onChange={e => updateZone(z.id, field, e.target.value)} />
                  </td>
                ))}
                <td><button type="button" disabled={zones.length === 1}
                  onClick={() => setZones(old => old.filter(row => row.id !== z.id))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Total shares: {format(shareTotal, 6)}%</p>
      <div className="lab-actions">
        <button type="button" disabled={zones.length >= 30} onClick={addZone}>Add zone</button>
        <button type="button" onClick={() => setZones(old => old.map(z => ({ ...z, share: String(100 / old.length) })))}>
          Equal shares
        </button>
        <button type="button" disabled={connected} onClick={reset}>Load Sakarya 2025</button>
      </div>

      <details className="formula-note">
        <summary>Network operating assumptions</summary>
        <div className="lab-grid">
          {operatingFields.map(([key, label]) => (
            <div key={key}>
              <label htmlFor={`network-${key}`}>{label}</label>
              <input id={`network-${key}`} type="number" min="0" step="any" value={operating[key]}
                onChange={e => setOperating(old => ({ ...old, [key]: e.target.value }))} />
            </div>
          ))}
        </div>
        <p>Other coefficients use the illustrative Sakarya case defaults. These settings are independent of the single-route simulator.</p>
      </details>

      {error && <p className="error-message" role="alert">{error}</p>}

      {result && (
        <>
          <div className="lab-grid" aria-live="polite">
            <div className="lab-stat">
              <small>HCS operating fleet</small>
              <h3>{result.hcs.feasible ? format(result.hcs.total.vehicles, 0) : "Infeasible"}</h3>
              <p>Collection + transfer vehicles</p>
            </div>
            <div className="lab-stat">
              <small>SCS operating fleet</small>
              <h3>{result.scs.feasible ? format(result.scs.total.vehicles, 0) : "Infeasible"}</h3>
              <p>Collection + transfer vehicles</p>
            </div>
          </div>
          {(!result.hcs.feasible || !result.scs.feasible) && (
            <p className="error-message" role="alert">
              At least one route cannot be served within the selected capacity and shift limits. Affected totals are undefined.
            </p>
          )}
          <h3>Network Performance</h3>
          {[
            { label: "Total vehicles", hcs: result.hcs.total.vehicles, scs: result.scs.total.vehicles },
            { label: "Total trips/day", hcs: result.hcs.total.trips, scs: result.scs.total.trips },
            { label: "Total km/day", hcs: result.hcs.total.routeKm, scs: result.scs.total.routeKm }
          ].map(metric => {
            const max = Math.max(metric.hcs ?? 0, metric.scs ?? 0, 1)
            return (
              <div key={metric.label}>
                <h4>{metric.label}</h4>
                {([
                  ["HCS", metric.hcs, "#60a5fa"],
                  ["SCS", metric.scs, "#83dba0"]
                ] as const).map(([name, value, color]) => (
                  <div key={name}>
                    <p className="lab-description">{name}: {format(value)}</p>
                    {value !== null && <div className="allocation-bar" style={{ height: "14px" }}
                      role="img" aria-label={`${name}: ${format(value)} ${metric.label}`}>
                      <div style={{ width: `${value / max * 100}%`, backgroundColor: color }} />
                    </div>}
                  </div>
                ))}
              </div>
            )
          })}
          <div className="allocation-table-wrapper">
            <table className="allocation-table">
              <thead><tr><th>Parameter</th><th>HCS</th><th>SCS</th></tr></thead>
              <tbody>{metrics.map(metric => (
                <tr key={metric.label}><td>{metric.label}</td><td>{format(metric.hcs)}</td><td>{format(metric.scs)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <h3>Zone Breakdown</h3>
          <div className="allocation-table-wrapper">
            <table className="allocation-table">
              <thead><tr><th>Zone</th><th>Waste (t/day)</th><th>HCS collection</th><th>SCS collection</th><th>Transfer fleet</th></tr></thead>
              <tbody>{result.rows.map(row => (
                <tr key={row.name}>
                  <td>{row.name}</td><td>{format(row.dailyWaste)}</td>
                  <td>{row.hcs.feasible ? format(row.hcs.requiredVehicles, 0) : "Infeasible"}</td>
                  <td>{row.scs.feasible ? format(row.scs.requiredVehicles, 0) : "Infeasible"}</td>
                  <td>{row.transfer === null ? "Direct" : row.transfer.feasible ? format(row.transfer.requiredVehicles, 0) : "Infeasible"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <h3>Waste Mass Balance</h3>
          <p>Direct delivery: {format(result.directWaste)} t/day</p>
          <p>Via transfer stations: {format(result.transferredWaste)} t/day</p>
          <p>Total service load: {format(result.dailyWaste)} t/day</p>
          <p className={Math.abs(result.massBalanceError) <= Math.max(1e-8, result.dailyWaste * 1e-12) ? "balance-ok" : "error-message"}>
            Allocation mass balance error: {Math.abs(result.massBalanceError).toExponential(3)} t/day
          </p>
          <p className="lab-description">Waste is counted once in the mass balance, regardless of how many transport stages it passes through.</p>
        </>
      )}
      <FleetEconomicsPanel network={result} />
      <div className="formula-note">
        <h3>Model Limitations</h3>
        <p>Dedicated fleets for independent service zones. No vehicle sharing, reserve fleet, traffic simulation, queuing or measured route distances.</p>
        <p>Calculated service load is a planned allocation, not evidence that all waste is delivered in an infeasible scenario.</p>
        <p>Fewer vehicles or shorter routes do not alone establish lower costs or emissions.</p>
      </div>
    </div>
  )
}
