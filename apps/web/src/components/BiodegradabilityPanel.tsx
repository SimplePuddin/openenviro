/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useLayoutEffect, useState } from "react"
import {useCityWorkspace} from "./cityContext"
import {materialsLabCopy,materialComponentLabel} from "../materialsLabCopy"
import {materialBiodegradabilityFromDraft,materialBiodegradabilityDraft,finiteMaterialResult,ownMaterialValue} from "../materialsLabAdapters"
import type {MaterialBiodegradabilitySettings} from "../../../../packages/core/src/materialCharacterization"
import { syntheticBiodegradabilityDraft } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"

import {
  analyzeBiodegradability
} from "../../../../packages/core/src/biodegradability"

type Props = {
  literalNames:boolean
  names:string[]
  components: {
    name: string
    dryMass: number
  }[] | null
}

const defaultFractions: Record<string, string> = {
  "Paper and cardboard": "60",
  "Metal": "0",
  "Glass": "0",
  "Plastic": "0",
  "Food": "80",
  "Ash and others": "0"
}

function format(value: number) {
  return value.toLocaleString(oeLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

export default function BiodegradabilityPanel({
  components,names,literalNames
}: Props) {
  const language=useOpenEnviroLanguage(),copy=materialsLabCopy(language),{materials}=useCityWorkspace()

  const [fractions, setFractions] =
    useState(syntheticBiodegradabilityDraft)
  const basis=useExpertProvenance(fractions)

  let result:ReturnType<typeof analyzeBiodegradability>|null=null
  let captured:MaterialBiodegradabilitySettings|null=null
  let error=""
  try{
    if(components===null)throw new Error('Correct the physical characterization inputs first.')
    const settings=materialBiodegradabilityFromDraft(names,fractions)
    result=finiteMaterialResult(analyzeBiodegradability(settings.components.map((row,i)=>({...row,dryMass:components[i].dryMass}))))
    captured=settings
  }catch(err){error=err instanceof Error&&!/^(Material|Complete)/.test(err.message)?err.message:copy.invalid}
  useLayoutEffect(()=>materials.registerBiodegradability({
    read:()=>({input:captured,status:basis.status,token:JSON.stringify({fractions,provenance:basis.snapshot})}),
    prepare:value=>{
      const next=materialBiodegradabilityDraft(fractions,value),before=structuredClone({fractions,provenance:basis.snapshot}),after={fractions:next,provenance:{origin:basis.origin,baseline:''}}
      const write=(snapshot:typeof before)=>{setFractions(snapshot.fractions);basis.restore(snapshot.provenance)}
      return {nextToken:JSON.stringify(after),apply:()=>write(after),restore:()=>write(before)}
    }
  }))

  const bioPercent =
    result?.biodegradableFraction != null
      ? result.biodegradableFraction * 100
      : null

  const remainingPercent =
    result?.remainingFraction != null
      ? result.remainingFraction * 100
      : null

  return (
    <div className="allocation-panel" data-oe-material-biodegradability>
      <p className="eyebrow">{oeText("BIOLOGICAL CHARACTERIZATION")}</p>

      <h2>{oeText("Biodegradability Analysis")}</h2>
      <ExpertProvenance id="biodegradability" basis={basis} linked/>
      <button type="button" data-oe-expert-reference="biodegradability" onClick={()=>{setFractions(defaultFractions);basis.select('historical',defaultFractions)}}>{language==='tr'?'Tarihsel biyobozunurluk referansını yükle':language==='de'?'Historische Abbaubarkeitsreferenz laden':'Load historical biodegradability reference'}</button>

      <p className="lab-description">{oeText("Estimate biodegradable dry matter using component-specific assumptions. Dry masses are received automatically from physical characterization.")}</p>

      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead>
            <tr>
              <th>{oeText("Component")}</th>
              <th>{oeText("Dry mass (t/day)")}</th>
              <th>{oeText("Biodegradable (%)")}</th>
              <th>{oeText("Biodegradable mass")}</th>
              <th>{oeText("Remaining mass")}</th>
            </tr>
          </thead>

          <tbody>
            {names.map((name, index) => {
              const component=components?.[index]
              const row = result?.components[index]

              return (
                <tr key={name} data-oe-material-name={name}>
                  <td data-oe-material-label="biodegradability" data-name={name} data-literal={String(literalNames)}>{materialComponentLabel(name,literalNames,oeText)}</td>

                  <td>{component?format(component.dryMass):'—'}</td>

                  <td>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      id={`material-biodegradability-${index}`}
                      aria-label={`${name} biodegradable percentage`}
                      style={{
                        minWidth: "90px",
                        maxWidth: "120px"
                      }}
                      value={ownMaterialValue(fractions,name) ?? ""}
                      onChange={event =>
                        setFractions(previous => ({
                          ...previous,
                          [name]: event.target.value
                        }))
                      }
                    />
                  </td>

                  <td>
                    {row
                      ? format(row.biodegradableDryMass)
                      : "—"}
                  </td>

                  <td>
                    {row
                      ? format(row.remainingDryMass)
                      : "—"}
                  </td>
                </tr>
              )
            })}

            {result && (
              <tr>
                <th>{oeText("Total")}</th>
                <th>{format(result.totalDryMass)}</th>
                <th>—</th>
                <th>
                  {format(result.biodegradableDryMass)}
                </th>
                <th>
                  {format(result.remainingDryMass)}
                </th>
              </tr>
            )}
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
            aria-label={
              bioPercent === null
                ? "No dry mass"
                : `${format(bioPercent)} percent biodegradable dry matter`
            }
          >
            <div style={{
              width: `${bioPercent ?? 0}%`,
              backgroundColor: "var(--oe-c-83dba0,#83dba0)"
            }} />

            <div style={{
              width: `${remainingPercent ?? 0}%`,
              backgroundColor: "var(--oe-c-64748b,#64748b)"
            }} />
          </div>

          <div className="lab-grid" aria-live="polite">
            <div className="lab-stat">
              <small>Biodegradable dry mass</small>

              <h3>
                {format(result.biodegradableDryMass)}
              </h3>

              <p>tonnes/day</p>

              <p>
                {bioPercent === null
                  ? "Undefined percentage"
                  : `${format(bioPercent)}% of dry mass`}
              </p>
            </div>

            <div className="lab-stat">
              <small>Remaining dry mass</small>

              <h3 style={{ color: "var(--oe-c-aabdb0,#aabdb0)" }}>
                {format(result.remainingDryMass)}
              </h3>

              <p>tonnes/day</p>

              <p>
                {remainingPercent === null
                  ? "Undefined percentage"
                  : `${format(remainingPercent)}% of dry mass`}
              </p>
            </div>
          </div>

          <p className={
            Math.abs(result.massBalanceError) <=
              Math.max(
                0.000001,
                result.totalDryMass * 1e-12
              )
              ? "balance-ok"
              : "error-message"
          }>
            Dry mass balance error:{" "}
            {Math.abs(
              result.massBalanceError
            ).toExponential(3)}{oeText(" t/day")}</p>
        </>
      )}

      <div className="formula-note">
        <h3>Calculation Logic</h3>

        <p>
          Biodegradable mass = Dry mass ×
          Biodegradable fraction
        </p>

        <p>
          Remaining mass = Dry mass −
          Biodegradable mass
        </p>

        <p>
          Default fractions are illustrative assumptions,
          not experimentally verified material properties.
        </p>

        <p>
          This model does not predict degradation rates,
          compost yield or methane production.
        </p>
      </div>

      <button
        type="button"
        onClick={() => setFractions(defaultFractions)}
      >
        Reset example assumptions
      </button>
    </div>
  )
}
