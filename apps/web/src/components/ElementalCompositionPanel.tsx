/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useLayoutEffect, useState } from "react"
import {useCityWorkspace} from "./cityContext"
import {materialsLabCopy,materialComponentLabel} from "../materialsLabCopy"
import {materialElementalFromDraft,materialElementalDraft,finiteMaterialResult,ownMaterialValue} from "../materialsLabAdapters"
import type {MaterialElementalSettings} from "../../../../packages/core/src/materialCharacterization"
import { syntheticChemistryDraft } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"

import {
  analyzeElementalComposition,
  ELEMENTS,
  ATOMIC_MASSES
} from "../../../../packages/core/src/elementalComposition"

import type {
  Element
} from "../../../../packages/core/src/elementalComposition"

type Props = {
  literalNames:boolean
  names:string[]
  components: {
    name: string
    dryMass: number
  }[] | null
}

type ElementDraft = Record<Element, string>

function values(
  C = 0,
  H = 0,
  O = 0,
  N = 0,
  S = 0,
  P = 0
): ElementDraft {
  return {
    C: String(C),
    H: String(H),
    O: String(O),
    N: String(N),
    S: String(S),
    P: String(P)
  }
}

const sakaryaChemistry: Record<string, ElementDraft> = {
  "Paper and cardboard":
    values(43.5, 6, 44, 0.3, 0.2, 0.1),

  "Metal":
    values(),

  "Glass":
    values(),

  "Plastic":
    values(60, 7.2, 22.8),

  "Food":
    values(48, 6.4, 37.6, 2.6, 0.4, 0.4),

  "Ash and others":
    values(50, 6, 35, 2, 0.2, 0.1)
}

export default function ElementalCompositionPanel({
  components,names,literalNames
}: Props) {
  const language=useOpenEnviroLanguage(),copy=materialsLabCopy(language),{materials}=useCityWorkspace()

  const [draft, setDraft] =
    useState<Record<string,ElementDraft>>(syntheticChemistryDraft)

  const [reference, setReference] =
    useState<Element>("P")
  const basis=useExpertProvenance({draft,reference})

  const format = (value: number, decimals = 2) =>
    value.toLocaleString(oeLocale(), {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })

  function updateElement(
    name: string,
    element: Element,
    value: string
  ) {
    setDraft(previous => ({
      ...previous,
      [name]: {
        ...(ownMaterialValue(previous,name)??Object.fromEntries(ELEMENTS.map(e=>[e,''])) as ElementDraft),
        [element]: value
      }
    }))
  }

  let result:ReturnType<typeof analyzeElementalComposition>|null=null
  let captured:MaterialElementalSettings|null=null
  let error=""
  try{
    if(components===null)throw new Error('Correct the physical characterization inputs first.')
    const settings=materialElementalFromDraft(names,{draft,reference})
    result=finiteMaterialResult(analyzeElementalComposition(settings.components.map((row,i)=>({...row,dryMass:components[i].dryMass})),settings.reference))
    captured=settings
  }catch(err){error=err instanceof Error&&!/^(Material|Complete)/.test(err.message)?err.message:copy.invalid}
  useLayoutEffect(()=>materials.registerElemental({
    read:()=>({input:captured,status:basis.status,token:JSON.stringify({raw:{draft,reference},provenance:basis.snapshot})}),
    prepare:value=>{
      const next=materialElementalDraft({draft,reference},value),before=structuredClone({raw:{draft,reference},provenance:basis.snapshot}),after={raw:{draft:next.draft,reference:next.reference},provenance:{origin:basis.origin,baseline:''}}
      const write=(snapshot:typeof before)=>{setDraft(snapshot.raw.draft);setReference(snapshot.raw.reference);basis.restore(snapshot.provenance)}
      return {nextToken:JSON.stringify(after),apply:()=>write(after),restore:()=>write(before)}
    }
  }))

  const ratios = result?.moleRatios ?? null

  return (
    <div className="allocation-panel" data-oe-material-elemental>
      <p className="eyebrow">{oeText("CHEMICAL CHARACTERIZATION")}</p>

      <h2>{oeText("Elemental Composition")}</h2>

      <p className="lab-description">{oeText("Define the elemental composition of each waste component on a dry-mass basis. Dry masses are received automatically from physical characterization.")}</p>
      <p className="formula-note">{copy.parallel}</p>

      <div className="allocation-table-wrapper">
        <table className="allocation-table">
          <thead>
            <tr>
              <th>{oeText("Component")}</th>

              {ELEMENTS.map(element => (
                <th key={element}>{element} (%)</th>
              ))}

              <th>{oeText("Total (%)")}</th>
            </tr>
          </thead>

          <tbody>
            {names.map((name,index) => {
              const row=ownMaterialValue(draft,name)
              const sum = ELEMENTS.reduce(
                (total, element) =>
                  total + Number(row?ownMaterialValue(row,element)??'':''),
                0
              )

              return (
                <tr key={name} data-oe-material-name={name}>
                  <td data-oe-material-label="elemental" data-name={name} data-literal={String(literalNames)}>{materialComponentLabel(name,literalNames,oeText)}</td>

                  {ELEMENTS.map(element => (
                    <td key={element}>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        id={`material-elemental-${index}-${element}`}
                        aria-label={`${name} ${element} percentage`}
                        style={{
                          minWidth: "72px",
                          maxWidth: "100px"
                        }}
                        value={row?ownMaterialValue(row,element)??'':''}
                        onChange={event =>
                          updateElement(
                            name,
                            element,
                            event.target.value
                          )
                        }
                      />
                    </td>
                  ))}

                  <td style={{
                    color: sum > 100.000000001
                      ? "var(--oe-c-fca5a5,#fca5a5)"
                      : "var(--oe-c-aabdb0,#aabdb0)"
                  }}>
                    {format(sum)}
                  </td>
                </tr>
              )
            })}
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
          <div className="lab-grid" aria-live="polite">
            <div className="lab-stat">
              <small>Total dry mass</small>
              <h3>{format(result.totalDryMass)}</h3>
              <p>tonnes/day</p>
            </div>

            <div className="lab-stat">
              <small>Characterized elemental mass</small>
              <h3>{format(result.totalElementMass)}</h3>
              <p>tonnes/day</p>
            </div>

            <div className="lab-stat">
              <small>Uncharacterized dry mass</small>
              <h3>
                {format(result.uncharacterizedDryMass)}
              </h3>
              <p>tonnes/day</p>
            </div>

            <div className="lab-stat">
              <small>Carbon / Nitrogen ratio</small>
              <h3>
                {result.carbonNitrogenRatio !== null &&
                Number.isFinite(result.carbonNitrogenRatio)
                  ? `${format(result.carbonNitrogenRatio)}:1`
                  : "Undefined"}
              </h3>
              <p>Mass ratio of raw waste</p>
            </div>
          </div>

          <h3>Elemental Mass Distribution</h3>

          {ELEMENTS.map(element => {
            const mass = result.elementMasses[element]

            const percentage =
              result.totalDryMass > 0
                ? mass / result.totalDryMass * 100
                : 0

            return (
              <div key={element}>
                <p className="lab-description">
                  {element}: {format(mass, 4)}{oeText(" t/day")}</p>

                <div className="allocation-bar"
                  style={{ height: "10px" }}>
                  <div style={{
                    width: `${percentage}%`,
                    backgroundColor: "var(--oe-c-83dba0,#83dba0)"
                  }} />
                </div>
              </div>
            )
          })}

          <h3>Molar Analysis</h3>

          <label htmlFor="reference-element">
            Reference element
          </label>

          <select
            id="reference-element"
            value={reference}
            style={{
              padding: "10px",
              background: "var(--oe-c-101914,#101914)",
              color: "var(--oe-c-e7eee9,#e7eee9)",
              border: "1px solid var(--oe-c-45614f,#45614f)",
              borderRadius: "6px",
              font: "inherit"
            }}
            onChange={event =>
              setReference(event.target.value as Element)
            }
          >
            {ELEMENTS.map(element => (
              <option key={element} value={element}>
                {element} = 1
              </option>
            ))}
          </select>

          <div className="allocation-table-wrapper">
            <table className="allocation-table">
              <thead>
                <tr>
                  <th>Element</th>
                  <th>{oeText("Mass (t/day)")}</th>
                  <th>Atomic mass (kg/kmol)</th>
                  <th>Amount (kmol/day)</th>
                  <th>Molar ratio</th>
                </tr>
              </thead>

              <tbody>
                {ELEMENTS.map(element => (
                  <tr key={element}>
                    <td>{element}</td>

                    <td>
                      {format(
                        result.elementMasses[element], 4
                      )}
                    </td>

                    <td>
                      {format(ATOMIC_MASSES[element], 3)}
                    </td>

                    <td>
                      {format(result.kmol[element], 4)}
                    </td>

                    <td>
                      {ratios &&
                      Number.isFinite(ratios[element])
                        ? format(ratios[element], 4)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {ratios ? (
            <div className="formula-note">
              <h3>Normalized Elemental Formula</h3>

              <p style={{
                fontSize: "22px",
                color: "var(--oe-c-83dba0,#83dba0)",
                overflowWrap: "anywhere"
              }}>
                {ELEMENTS.filter(
                  element => ratios[element] > 0
                ).map(element => (
                  <span key={element}>
                    {element}
                    {element !== reference && (
                      <sub>
                        {ratios[element].toFixed(2)}
                      </sub>
                    )}
                  </span>
                ))}
              </p>

              <p>
                Normalized to {reference} = 1.
                This represents elemental mole ratios,
                not a discrete chemical molecule.
              </p>
            </div>
          ) : (
            <p className="lab-description">
              Molar ratios are undefined because
              the selected reference element
              has zero mass.
            </p>
          )}

          <p className={
            Math.abs(result.massBalanceError) <=
              Math.max(
                0.000001,
                result.totalDryMass * 1e-12
              )
              ? "balance-ok"
              : "error-message"
          }>
            Elemental mass balance error:{" "}
            {Math.abs(
              result.massBalanceError
            ).toExponential(3)}{oeText(" t/day")}</p>
        </>
      )}

      <div className="formula-note">
        <h3>Calculation Logic</h3>

        <p>
          Element mass = Dry mass × Element fraction
        </p>

        <p>
          Element amount = Element mass × 1000
          / Atomic mass
        </p>

        <p>
          C/N = Total carbon mass / Total nitrogen mass
        </p>

        <p>
          Uncharacterized dry mass is retained
          in the mass balance and is not
          automatically assumed to be ash.
        </p>

        <p>
          The selected elemental values are assumptions.
          Zero entries represent no assigned
          elemental content in this model.
          They do not prove that a material
          contains none of those elements.
        </p>
      </div>

      <button
        type="button"
        data-oe-expert-reference="chemistry"
        onClick={() => {
          setDraft(sakaryaChemistry)
          setReference("P")
          basis.select('historical',{draft:sakaryaChemistry,reference:'P'})
        }}
      >
        Load Sakarya chemistry
      </button>
      <ExpertProvenance id="chemistry" basis={basis} linked/>
    </div>
  )
}
