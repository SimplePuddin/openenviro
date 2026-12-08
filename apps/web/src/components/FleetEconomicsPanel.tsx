/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useLayoutEffect, useState } from "react"
import { compareFleetEconomics, EXAMPLE_FLEET_ECONOMICS } from "../../../../packages/core/src/fleetEconomics"
import type { FleetNetworkResult, VehicleEconomics, FleetEconomicsInput } from "../../../../packages/core/src/fleetEconomics"
import {useCityWorkspace} from './cityContext'
import {useExpertProvenance} from './useExpertProvenance'
import {economicsSettingsDraft} from '../operationsLabAdapters'

type VehicleKey = "hcs" | "scs" | "transfer"
type VehicleDraft = Record<keyof VehicleEconomics, string>
const vehicles: { key: VehicleKey; label: string }[] = [
  { key: "hcs", label: "HCS" }, { key: "scs", label: "SCS" }, { key: "transfer", label: "Transfer" }
]
const fields: [keyof VehicleEconomics, string][] = [
  ["fuelLitresPer100Km", "Distance-based fuel (L/100 km)"],
  ["extraFuelLitresPerTrip", "Extra fuel per trip (L)"],
  ["crewCostPerVehicleDay", "Crew cost per vehicle/day (CU)"],
  ["maintenanceCostPerKm", "Maintenance per km (CU)"],
  ["purchaseCostPerVehicle", "Purchase cost per vehicle (CU)"],
  ["usefulLifeYears", "Useful life (years)"]
]
function toDraft(v: VehicleEconomics): VehicleDraft {
  return Object.fromEntries(fields.map(([key]) => [key, String(v[key])])) as VehicleDraft
}
function defaults() {
  return { hcs: toDraft(EXAMPLE_FLEET_ECONOMICS.hcs), scs: toDraft(EXAMPLE_FLEET_ECONOMICS.scs),
    transfer: toDraft(EXAMPLE_FLEET_ECONOMICS.transfer) }
}
function n(value: string) {
  if (!value.trim() || !Number.isFinite(Number(value))) throw new RangeError("Complete all numeric economics inputs.")
  return Number(value)
}
function format(value: number | null, digits = 2) {
  return value === null ? "—" : value.toLocaleString(oeLocale(), { maximumFractionDigits: digits })
}
function parseVehicle(draft: VehicleDraft): VehicleEconomics {
  return Object.fromEntries(fields.map(([key]) => [key, n(draft[key])])) as VehicleEconomics
}

export default function FleetEconomicsPanel({ network }: { network: FleetNetworkResult | null }) {
  const language=useOpenEnviroLanguage(),{operations}=useCityWorkspace()

  const [days, setDays] = useState(String(EXAMPLE_FLEET_ECONOMICS.operatingDays))
  const [fuelPrice, setFuelPrice] = useState(String(EXAMPLE_FLEET_ECONOMICS.fuelPricePerLitre))
  const [factor, setFactor] = useState(String(EXAMPLE_FLEET_ECONOMICS.co2KgPerLitre))
  const [drafts, setDrafts] = useState(defaults)
  const basis=useExpertProvenance({days,fuelPrice,factor,drafts})
  function reset() {
    setDays(String(EXAMPLE_FLEET_ECONOMICS.operatingDays))
    setFuelPrice(String(EXAMPLE_FLEET_ECONOMICS.fuelPricePerLitre))
    setFactor(String(EXAMPLE_FLEET_ECONOMICS.co2KgPerLitre))
    setDrafts(defaults())
    basis.select('synthetic',{days:String(EXAMPLE_FLEET_ECONOMICS.operatingDays),fuelPrice:String(EXAMPLE_FLEET_ECONOMICS.fuelPricePerLitre),factor:String(EXAMPLE_FLEET_ECONOMICS.co2KgPerLitre),drafts:defaults()})
  }
  let result: ReturnType<typeof compareFleetEconomics> | null = null
  let captured:FleetEconomicsInput|null=null
  let error = ""
  try {
    if (network === null) throw new RangeError("Correct the fleet network inputs first.")
    const input: FleetEconomicsInput = { operatingDays: n(days), fuelPricePerLitre: n(fuelPrice),
      co2KgPerLitre: n(factor), hcs: parseVehicle(drafts.hcs), scs: parseVehicle(drafts.scs),
      transfer: parseVehicle(drafts.transfer) }
    result = compareFleetEconomics(network, input)
    captured=input
  } catch (err) {
    error = err instanceof Error ? err.message : "Invalid economics inputs."
  }
  useLayoutEffect(()=>operations.registerEconomics({
    read:()=>({input:captured,status:basis.status,token:JSON.stringify({days,fuelPrice,factor,drafts,provenance:basis.snapshot})}),
    prepare:value=>{
      const next=economicsSettingsDraft(value),before={days,fuelPrice,factor,drafts:structuredClone(drafts)},provenance={...basis.snapshot}
      const write=(d:typeof next)=>{setDays(d.days);setFuelPrice(d.fuelPrice);setFactor(d.factor);setDrafts(d.drafts)}
      return {nextToken:JSON.stringify({...next,provenance:{...provenance,baseline:''}}),apply:()=>{write(next);basis.markEdited()},restore:()=>{write(before);basis.restore(provenance)}}
    }
  }))
  const metrics = result ? [
    { label: "Fuel (L/day)", h: result.hcs?.dailyFuel ?? null, s: result.scs?.dailyFuel ?? null },
    { label: "Fuel (L/year)", h: result.hcs?.annualFuel ?? null, s: result.scs?.annualFuel ?? null },
    { label: "Fuel (L/tonne)", h: result.hcs?.fuelPerTonne ?? null, s: result.scs?.fuelPerTonne ?? null },
    { label: "Direct CO2 (kg/day)", h: result.hcs?.dailyCO2Kg ?? null, s: result.scs?.dailyCO2Kg ?? null },
    { label: "Direct CO2 (t/year)", h: result.hcs ? result.hcs.annualCO2Kg / 1000 : null, s: result.scs ? result.scs.annualCO2Kg / 1000 : null },
    { label: "Direct CO2 (kg/tonne)", h: result.hcs?.co2KgPerTonne ?? null, s: result.scs?.co2KgPerTonne ?? null },
    { label: "Initial fleet investment (CU)", h: result.hcs?.investmentCost ?? null, s: result.scs?.investmentCost ?? null },
    { label: "Annual fuel cost (CU)", h: result.hcs?.annualFuelCost ?? null, s: result.scs?.annualFuelCost ?? null },
    { label: "Annual crew cost (CU)", h: result.hcs?.annualCrewCost ?? null, s: result.scs?.annualCrewCost ?? null },
    { label: "Annual maintenance cost (CU)", h: result.hcs?.annualMaintenanceCost ?? null, s: result.scs?.annualMaintenanceCost ?? null },
    { label: "Annual operating cost (CU)", h: result.hcs?.annualOperatingCost ?? null, s: result.scs?.annualOperatingCost ?? null },
    { label: "Annualized capital cost (CU)", h: result.hcs?.annualCapitalCost ?? null, s: result.scs?.annualCapitalCost ?? null },
    { label: "Total annual cost (CU)", h: result.hcs?.annualCost ?? null, s: result.scs?.annualCost ?? null },
    { label: "Total cost per operating day (CU)", h: result.hcs?.dailyCost ?? null, s: result.scs?.dailyCost ?? null },
    { label: "Cost per tonne (CU/t)", h: result.hcs?.costPerTonne ?? null, s: result.scs?.costPerTonne ?? null }
  ] : []
  return (
    <div className="allocation-panel" id="fleet-economics">
      <p className="eyebrow">{oeText("ECONOMICS & ENVIRONMENT")}</p>
      <h2>{oeText("Fleet Economics and Environmental Impact")}</h2>
      <p data-oe-economics-source={basis.status}>{language==='tr'?(basis.status==='SYNTHETIC'?'Sentetik ekonomik varsayımlar.':'Düzenlenmiş, doğrulanmamış ekonomik varsayımlar.'):language==='de'?(basis.status==='SYNTHETIC'?'Synthetische wirtschaftliche Annahmen.':'Bearbeitete, ungeprüfte wirtschaftliche Annahmen.'):(basis.status==='SYNTHETIC'?'Synthetic economic assumptions.':'Edited, unverified economic assumptions.')}</p>
      <p className="lab-description">{oeText("Uses the current multi-zone fleet results above, including transfer vehicles. All monetary inputs use the same user-selected currency unit (CU). Default costs and consumption rates are illustrative, not market prices or measured fleet data.")}</p>
      <div className="lab-grid">
        {([
          ["days", "Operating days per year", days, setDays],
          ["price", "Fuel price (CU/L)", fuelPrice, setFuelPrice],
          ["factor", "Direct CO2 factor (kg/L)", factor, setFactor]
        ] as const).map(([key, label, value, set]) => (
          <div key={key}>
            <label htmlFor={`economics-${key}`}>{oeText(label)}</label>
            <input id={`economics-${key}`} type="number" min="0" step={key === "days" ? "1" : "any"} value={value} onChange={e => set(e.target.value)} />
          </div>
        ))}
      </div>
      <h3>{oeText("Vehicle assumptions")}</h3>
      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead><tr><th>{oeText("Parameter")}</th>{vehicles.map(v => <th key={v.key}>{oeText(v.label)}</th>)}</tr></thead>
          <tbody>{fields.map(([key, label]) => (
            <tr key={key}><td>{oeText(label)}</td>{vehicles.map(v => (
              <td key={v.key}><input type="number" min="0" step="any" style={{ minWidth: "100px" }} aria-label={`${v.label}: ${label}`} value={drafts[v.key][key]}
                onChange={e => { const value = e.target.value; setDrafts(old => ({ ...old, [v.key]: { ...old[v.key], [key]: value } })) }} /></td>
            ))}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="lab-description">{oeText("Extra fuel per trip covers assumed handling, idling or compactor operation not already included in the distance-based fuel rate. Set it to zero if your fuel rate already covers these activities.")}</p>
      <button type="button" onClick={reset}>{oeText("Reset economics assumptions")}</button>
      {error && <p className="error-message" role="alert">{error}</p>}
      {result && (
        <>
          <p>{oeText("Annual unique service mass: ")}{format(result.annualWaste)}{oeText(" tonnes")}</p>
          {(!result.hcs || !result.scs) && <p className="error-message">{oeText("Infeasible networks have no economic or emission estimates.")}</p>}
          <div className="lab-grid" aria-live="polite">
            {([
              ["HCS", result.hcs], ["SCS", result.scs]
            ] as const).map(([name, r]) => (
              <div className="lab-stat" key={name}>
                <small>{name}{oeText(" total annual cost")}</small><h3>{r ? format(r.annualCost) : oeText("Infeasible")}</h3><p>{oeText("CU/year")}</p>
                <p>{format(r?.costPerTonne ?? null)}{oeText(" CU/tonne")}</p>
              </div>
            ))}
          </div>
          {result.hcs && result.scs && result.annualWaste > 0 && (
            <div className="formula-note">
              <h3>{oeText("Scenario comparison")}</h3>
              <p>{result.hcs.annualCost === result.scs.annualCost ? oeText("Equal annual costs.") : `${result.hcs.annualCost < result.scs.annualCost ? "HCS" : "SCS"} has the lower modeled annual cost.`}{oeText(" Absolute difference: ")}{format(Math.abs(result.annualCostDifference ?? 0))}{oeText(" CU/year.")}</p>
              <p>{result.hcs.annualCO2Kg === result.scs.annualCO2Kg ? oeText("Equal direct CO2 emissions.") : `${result.hcs.annualCO2Kg < result.scs.annualCO2Kg ? "HCS" : "SCS"} has the lower modeled direct CO2 emissions.`}{oeText(" Absolute difference: ")}{format(Math.abs(result.annualCO2DifferenceKg ?? 0) / 1000)}{oeText(" t CO2/year.")}</p>
              <p>{oeText("These are conditional comparisons, not a complete system recommendation.")}</p>
            </div>
          )}
          {metrics.filter(m => ["Fuel (L/day)", "Direct CO2 (t/year)", "Total annual cost (CU)"].includes(m.label)).map(m => {
            const max = Math.max(m.h ?? 0, m.s ?? 0, 1)
            return <div key={m.label}><h3>{oeText(m.label)}</h3>{([
              ["HCS", m.h, "var(--oe-c-60a5fa,#60a5fa)"], ["SCS", m.s, "var(--oe-c-83dba0,#83dba0)"]
            ] as const).map(([name, value, color]) => <div key={name}>
              <p>{name}: {format(value)}</p>{value !== null && <div className="allocation-bar" role="img" aria-label={`${name}: ${format(value)} ${m.label}`} style={{ height: "14px" }}><div style={{ width: `${value / max * 100}%`, backgroundColor: color }} /></div>}
            </div>)}</div>
          })}
          <div className="allocation-table-wrapper"><table className="allocation-table">
            <thead><tr><th>{oeText("Metric")}</th><th>{oeText("HCS + transfer")}</th><th>{oeText("SCS + transfer")}</th></tr></thead>
            <tbody>{metrics.map(m => <tr key={m.label}><td>{oeText(m.label)}</td><td>{format(m.h)}</td><td>{format(m.s)}</td></tr>)}</tbody>
          </table></div>
          <p className="lab-description">{oeText("Per-tonne values count the service mass once. Zero service mass has no defined per-tonne values.")}</p>
        </>
      )}
      <div className="formula-note">
        <h3>{oeText("Calculation logic and limitations")}</h3>
        <p>{oeText("Fuel = Distance × L/100 km ÷ 100 + Trips × extra L/trip.")}</p>
        <p>{oeText("Direct CO2 = Fuel × combustion emission factor.")}</p>
        <p>{oeText("Annual cost = Fuel + crew + distance-based maintenance + purchase cost / useful life. The annualized capital cost assumes straight-line depreciation, no financing and no resale value; initial investment is reported separately, not added again.")}</p>
        <p>{oeText("Repeated identical operating days, dedicated active fleets and no reserve vehicles. Crew cost is the full crew cost per operating vehicle per day. No facility costs, taxes, upstream fuel emissions, CH4, N2O or vehicle manufacturing emissions. Direct CO2 only, not life-cycle CO2e.")}</p>
        <p>Default diesel factor: 10.21 kg CO2/US gallon ÷ 3.785411784 L/US gallon (approximately 2.697 kg/L). Source: <a href="https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf#page=2" target="_blank" rel="noreferrer">US EPA, Emission Factors for Greenhouse Gas Inventories (2025), Table 2</a>.</p>
      </div>
    </div>
  )
}
