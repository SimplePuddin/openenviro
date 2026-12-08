/* OE_LOCALIZED_NUMBER_M1903 */
import LocalizedNumberInput, { LocalizedNumberHint } from "./LocalizedNumberInput"
import { parseCanonicalEngineeringNumber } from "../../../../packages/core/src/localizedNumber"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useState } from "react"

import { calculateHCS } from "../../../../packages/core/src/hcs"
import { calculateSCS } from "../../../../packages/core/src/scs"
import { calculateTransfer } from "../../../../packages/core/src/transfer"
import FleetComparisonPanel from "./FleetComparisonPanel"
import type { FleetLoadSnapshot } from "../../../../packages/core/src/fleetServiceLoad"
import { syntheticFleetDraft } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"

type Mode = "hcs" | "scs" | "transfer"

const base = {
  dailyWaste: String(1123693 * 1.1 / 1000 * 0.7 / 3),
  haulOneWayKm: "20",
  shiftHours: "8",
  offRoutePercent: "15",
  depotMinutes: "0",

  nominalPayload: "4",
  utilizationPercent: "90",

  pickupMinutes: "5",
  unloadingMinutes: "5",
  siteMinutes: "25",

  localDistanceKm: "1",
  localA: "0.060",
  localB: "0.042",

  haulA: "0.0022",
  haulB: "0.014",

  containerVolume: "0.8",
  looseDensity: "0.25",
  vehicleVolume: "20",
  compactionFactor: "2",
  maxPayload: "10",

  serviceMinutes: "3",
  betweenMinutes: "3",
  betweenDistanceKm: "1"
}

type Draft = typeof base
type Field = [keyof Draft, string]

const presets: Record<Mode, Draft> = {
  hcs: { ...base },

  scs: {
    ...base,
    siteMinutes: "15"
  },

  transfer: {
    ...base,
    nominalPayload: "20",
    haulOneWayKm: "36"
  }
}
function syntheticPresets():Record<Mode,Draft> {
  const d=syntheticFleetDraft()
  return {hcs:{...d},scs:{...d},transfer:{...d,nominalPayload:'22',haulOneWayKm:'30',pickupMinutes:'8',unloadingMinutes:'6'}}
}

const modes: { id: Mode; label: string }[] = [
  { id: "hcs", label: "HCS" },
  { id: "scs", label: "SCS" },
  { id: "transfer", label: "Transfer Station" }
]

const descriptions: Record<Mode, string> = {
  hcs:
    "Transport one loaded container per trip.",

  scs:
    "Empty multiple stationary containers into a compactor truck.",

  transfer:
    "Transport consolidated waste from a transfer station to a receiving facility."
}

const sharedFields: Field[] = [
  ["dailyWaste", "Daily service load (t/day)"],
  ["haulOneWayKm", "One-way haul distance (km)"],
  ["shiftHours", "Working shift (hours)"],
  ["offRoutePercent", "Off-route factor (%)"],
  ["utilizationPercent", "Load utilization (%)"],
  ["siteMinutes", "Receiving-site time (min)"],
  ["depotMinutes", "Additional depot time (min/day)"]
]

const modeFields: Record<Mode, Field[]> = {
  hcs: [
    ["nominalPayload", "Nominal payload (t)"],
    ["pickupMinutes", "Container pickup time (min)"],
    ["unloadingMinutes", "Container return time (min)"],
    ["localDistanceKm", "Local distance per trip (km)"]
  ],

  scs: [
    ["containerVolume", "Container volume (m³)"],
    ["looseDensity", "Loose waste density (t/m³)"],
    ["vehicleVolume", "Vehicle body volume (m³)"],
    ["compactionFactor", "Compaction factor"],
    ["maxPayload", "Maximum payload (t)"],
    ["serviceMinutes", "Service time per container (min)"],
    ["betweenMinutes", "Time between containers (min)"],
    ["betweenDistanceKm", "Distance between containers (km)"]
  ],

  transfer: [
    ["nominalPayload", "Nominal truck payload (t)"],
    ["pickupMinutes", "Loading time (min)"],
    ["unloadingMinutes", "Unloading time (min)"]
  ]
}

type Detail = {
  label: string
  value: string
}

type Summary = {
  feasible: boolean
  vehicles: number | null
  requiredTrips: number | null
  tripsPerVehicle: number
  tripHours: number | null
  availableHours: number
  payload: number
  routeKm: number | null
  details: Detail[]
}

function format(
  value: number | null,
  decimals = 2
) {
  if (value === null || !Number.isFinite(value)) {
    return "—"
  }

  return value.toLocaleString(oeLocale(), {
    maximumFractionDigits: decimals
  })
}

function evaluate(mode: Mode, draft: Draft): Summary {
  function n(key: keyof Draft) {
    const raw = draft[key]
    const value = parseCanonicalEngineeringNumber(raw)

    if (!raw.trim() || !Number.isFinite(value)) {
      throw new RangeError(
        "Complete all required numeric inputs."
      )
    }

    return value
  }

  const common = {
    dailyWaste: n("dailyWaste"),
    utilization: n("utilizationPercent") / 100,
    siteMinutes: n("siteMinutes"),
    haulOneWayKm: n("haulOneWayKm"),
    haulA: n("haulA"),
    haulB: n("haulB"),
    shiftHours: n("shiftHours"),
    offRouteFraction: n("offRoutePercent") / 100,
    depotMinutes: n("depotMinutes")
  }

  if (mode === "scs") {
    const r = calculateSCS({
      ...common,

      containerVolume: n("containerVolume"),
      looseDensity: n("looseDensity"),
      vehicleVolume: n("vehicleVolume"),
      compactionFactor: n("compactionFactor"),
      maxPayload: n("maxPayload"),

      serviceMinutes: n("serviceMinutes"),
      betweenMinutes: n("betweenMinutes"),
      betweenDistanceKm: n("betweenDistanceKm")
    })

    return {
      feasible: r.feasible,
      vehicles: r.requiredVehicles,
      requiredTrips: r.requiredTrips,
      tripsPerVehicle: r.tripsPerVehicle,
      tripHours: r.tripHours,
      availableHours: r.availableHours,
      payload: r.fullLoadMass,
      routeKm: r.dailyRouteKm,

      details: [
        {
          label: "Required containers per day",
          value: format(r.requiredBins, 0)
        },
        {
          label: "Physical container limit per trip",
          value: format(r.maxBins, 0)
        },
        {
          label: "Selected containers per trip",
          value: format(r.binsPerTrip, 0)
        },
        {
          label: "Containers served per vehicle per shift",
          value: format(r.binsPerVehicle, 0)
        },
        {
          label: "Loose volume per selected trip",
          value: `${format(r.fullLoadVolume)} m³`
        },
        {
          label: "Mass per container",
          value: `${format(r.binMass, 4)} t`
        },
        {
          label: "Containers on final trip",
          value: format(r.lastTripBins, 0)
        }
      ]
    }
  }

  const nominalPayload = n("nominalPayload")

  const r = mode === "hcs"
    ? calculateHCS({
        ...common,
        nominalPayload,

        pickupMinutes: n("pickupMinutes"),
        unloadingMinutes: n("unloadingMinutes"),

        localDistanceKm: n("localDistanceKm"),
        localA: n("localA"),
        localB: n("localB")
      })
    : calculateTransfer({
        ...common,
        nominalPayload,

        loadingMinutes: n("pickupMinutes"),
        unloadingMinutes: n("unloadingMinutes")
      })

  return {
    feasible: r.feasible,
    vehicles: r.requiredVehicles,
    requiredTrips: r.requiredTrips,
    tripsPerVehicle: r.tripsPerVehicle,
    tripHours: r.tripHours,
    availableHours: r.availableHours,
    payload: r.payload,
    routeKm: r.requiredRouteKmPerDay,

    details: [
      {
        label: "Round-trip haul distance",
        value: `${format(r.roundTripKm)} km`
      },
      {
        label: "Haul duration",
        value: `${format(r.haulHours * 60)} min`
      },
      {
        label: "Handling and local travel",
        value: `${format(r.pickupHours * 60)} min`
      },
      {
        label: "Daily capacity per vehicle",
        value: `${format(r.capacityPerVehicle)} t/day`
      }
    ]
  }
}

export default function FleetManager({ allocation }: {
  allocation: FleetLoadSnapshot | null
}) {
  useOpenEnviroLanguage();

  const [mode, setMode] = useState<Mode>("hcs")

  const [drafts, setDrafts] = useState(syntheticPresets)
  const hcsBasis=useExpertProvenance(drafts.hcs)
  const scsBasis=useExpertProvenance(drafts.scs)
  const transferBasis=useExpertProvenance(drafts.transfer)
  const basis={hcs:hcsBasis,scs:scsBasis,transfer:transferBasis}[mode]

  const draft = drafts[mode]

  function update(key: keyof Draft, value: string) {
    setDrafts(previous => ({
      ...previous,
      [mode]: {
        ...previous[mode],
        [key]: value
      }
    }))
  }

  function loadPreset(distance: number) {
    const next={...presets[mode],haulOneWayKm:String(distance)}
    basis.select('historical',next)
    setDrafts(previous => ({
      ...previous,
      [mode]: next
    }))
  }

  function renderField([key, label]: Field) {
    return (
      <div key={key}>
        <label htmlFor={`fleet-${key}`}>
          {key === "utilizationPercent" && mode === "scs"
            ? "Container utilization (%)"
            : oeText(label)}
        </label>

        <LocalizedNumberInput
          id={`fleet-${key}`}
          value={draft[key]}
          onValueChange={value => update(key, value)}
        />
      </div>
    )
  }

  let result: Summary | null = null
  let error = ""

  try {
    result = evaluate(mode, draft)
  } catch (err) {
    error = err instanceof Error
      ? err.message
      : "Invalid fleet inputs."
  }

  const advancedFields: Field[] = [
    ["haulA", "Haul constant a (h)"],
    ["haulB", "Haul coefficient b (h/km)"]
  ]

  if (mode === "hcs") {
    advancedFields.push(
      ["localA", "Local travel constant a (h)"],
      ["localB", "Local travel coefficient b (h/km)"]
    )
  }

  return (
    <section className="calculator" id="fleet-lab">
      <p className="eyebrow">{oeText("LAB 03")}</p>
      <h2>{oeText("Fleet Manager")}</h2>
      <ExpertProvenance id="fleet" basis={basis}/>
      <button type="button" data-oe-expert-reference="fleet" onClick={()=>{setDrafts(presets);hcsBasis.select('historical',presets.hcs);scsBasis.select('historical',presets.scs);transferBasis.select('historical',presets.transfer)}}>{oeText("Load Sakarya 2025")}</button>

      <p className="lab-description">
        Explore municipal waste collection
        and transportation systems.
      </p>

      <div className="lab-actions">
        {modes.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={mode === item.id}
            onClick={() => setMode(item.id)}
            style={{
              background: mode === item.id
                ? "var(--oe-c-83dba0,#83dba0)"
                : "var(--oe-c-101914,#101914)",
              color: mode === item.id
                ? "var(--oe-c-101914,#101914)"
                : "var(--oe-c-e7eee9,#e7eee9)",
              border: "1px solid var(--oe-c-45614f,#45614f)"
            }}
          >
            {oeText(item.label)}
          </button>
        ))}
      </div>

      <h3>{oeText(modes.find(item => item.id === mode)?.label)}</h3>

      <p className="lab-description">
        {oeText(descriptions[mode])}
      </p>

      <h3>{oeText("Example Scenarios")}</h3>

      <div className="lab-actions">
        <button
          type="button"
          onClick={() =>
            loadPreset(mode === "transfer" ? 36 : 20)
          }
        >
          Geyve
        </button>

        <button
          type="button"
          onClick={() =>
            loadPreset(mode === "transfer" ? 38 : 25)
          }
        >
          Karasu
        </button>

        {mode !== "transfer" && (
          <button
            type="button"
            onClick={() => loadPreset(15)}
          >{oeText("Direct to SEKAY")}</button>
        )}
      </div>

      <p className="lab-description">{oeText("Presets use illustrative Sakarya 2025 engineering assumptions for one service zone. Loading a preset resets the current mode.")}</p>

      <h3>{oeText("Operational Parameters")}</h3>
      <LocalizedNumberHint />

      <div className="lab-grid">
        {sharedFields.map(renderField)}
        {modeFields[mode].map(renderField)}
      </div>

      <details className="formula-note">
        <summary>{oeText("Advanced travel coefficients")}</summary>

        <div className="lab-grid">
          {advancedFields.map(renderField)}
        </div>

        <p>{oeText("These coefficients describe assumed travel-time relationships and should be calibrated with local route data.")}</p>
      </details>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <div className="result" aria-live="polite">
            <small>{oeText("Required operating fleet")}</small>

            <h2 style={{
              color: result.feasible
                ? "var(--oe-c-83dba0,#83dba0)"
                : "var(--oe-c-fca5a5,#fca5a5)"
            }}>
              {result.feasible
                ? `${format(result.vehicles, 0)} vehicles`
                : oeText("Infeasible scenario")}
            </h2>

            <p>
              {!result.feasible
                ? oeText("Check payload capacity and available shift time.")
                : Number(draft.dailyWaste) === 0
                  ? oeText("No waste requires transportation.")
                  : oeText("Dedicated active vehicles; reserve fleet excluded.")}
            </p>
          </div>

          <div className="lab-grid">
            {[
              {
                label: "Trip duration",
                value: format(result.tripHours, 4),
                unit: "hours/trip"
              },
              {
                label: "Effective shift",
                value: format(result.availableHours),
                unit: "hours/day"
              },
              {
                label: "Required trips",
                value: format(result.requiredTrips, 0),
                unit: "trips/day"
              },
              {
                label: "Trips per vehicle",
                value: format(result.tripsPerVehicle, 0),
                unit: "trips/shift"
              },
              {
                label: "Selected trip payload",
                value: format(result.payload),
                unit: "tonnes/trip"
              },
              {
                label: "Required route distance",
                value: format(result.routeKm),
                unit: "km/day"
              }
            ].map(item => (
              <div className="lab-stat" key={item.label}>
                <small>{oeText(item.label)}</small>
                <h3>{item.value}</h3>
                <p>{oeText(item.unit)}</p>
              </div>
            ))}
          </div>

          {result.tripHours !== null &&
           result.availableHours > 0 && (
            <>
              <h3>{oeText("Trip Time vs. Available Shift")}</h3>

              <div
                className="allocation-bar"
                role="img"
                aria-label={
                  `${format(result.tripHours, 4)} hours per trip; ` +
                  `${format(result.availableHours)} hours available`
                }
              >
                <div style={{
                  width: `${Math.min(
                    100,
                    result.tripHours /
                    result.availableHours * 100
                  )}%`,
                  backgroundColor:
                    result.tripHours > result.availableHours + 1e-9
                      ? "var(--oe-c-dc6363,#dc6363)"
                      : "var(--oe-c-83dba0,#83dba0)"
                }} />
              </div>

              <p className="lab-description">{oeText("One planned trip:")}{" "}
                {format(result.tripHours, 4)} h
                {" / "}
                {format(result.availableHours)} h available.
              </p>
            </>
          )}

          <h3>{oeText("Engineering Details")}</h3>

          <div className="allocation-table-wrapper">
            <table className="allocation-table">
              <thead>
                <tr>
                  <th>{oeText("Parameter")}</th>
                  <th>{oeText("Result")}</th>
                </tr>
              </thead>

              <tbody>
                {result.details.map(item => (
                  <tr key={item.label}>
                    <td>{oeText(item.label)}</td>
                    <td>{item.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className={
            result.feasible
              ? "balance-ok"
              : "error-message"
          }>
            {result.feasible
              ? oeText("Model capacity and shift checks passed.")
              : oeText("The selected operating conditions are infeasible.")}
          </p>
        </>
      )}

      <div className="formula-note">
        <h3>Model Assumptions</h3>

        <p>
          Effective shift = Shift × (1 − Off-route factor)
          − Additional depot time.
        </p>

        <p>
          Haul time = a + b × Round-trip distance.
        </p>

        <p>
          Required vehicles are rounded upward.
          Complete trips per shift are limited
          by available working time.
        </p>

        {mode === "scs" && (
          <p>
            The model maximizes containers served
            per shift using uniform planned trip loads,
            subject to mass and volume limits.
          </p>
        )}

        <p>
          Traffic, reserve vehicles, maintenance,
          routing variability and shared fleets
          are not included.
        </p>

        <p>
          Required distance is a planning estimate,
          not GPS-measured or completed travel.
        </p>
      </div>

      <button
        type="button"
        onClick={() =>
          loadPreset(mode === "transfer" ? 36 : 20)
        }
      >
        Reset current scenario
      </button>
      <FleetComparisonPanel allocation={allocation} />
    </section>
  )
}
