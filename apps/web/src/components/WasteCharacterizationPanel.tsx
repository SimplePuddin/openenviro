/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"

import { useLayoutEffect, useState, useSyncExternalStore } from "react"
import {useCityWorkspace} from "./cityContext"
import LocalizedNumberInput from "./LocalizedNumberInput"
import {MATERIAL_LOAD_STREAMS,resolveMaterialLoad,type MaterialLoadSources} from "../../../../packages/core/src/materialLoad"
import type {MaterialPhysicalSettings} from "../../../../packages/core/src/materialCharacterization"
import {initialMaterialLoad,materialFractionFromDraft,materialPhysicalFromDraft,materialPhysicalDraft,finiteMaterialResult,type MaterialLoadDraft} from "../materialsLabAdapters"
import {materialsLabCopy,materialComponentLabel} from "../materialsLabCopy"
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
  const language=useOpenEnviroLanguage(),copy=materialsLabCopy(language),active=useCityWorkspace(),connected=active.state.mode==='connected'
  const [load,setLoad]=useState(initialMaterialLoad)
  const [literalNames,setLiteralNames]=useState(false)
  const transferLoad=useSyncExternalStore(active.materials.subscribeTransferLoad,active.materials.getTransferLoad,active.materials.getTransferLoad)

  const [components, setComponents] =
    useState(syntheticCompositionDraft)
  const basis=useExpertProvenance({components,load})
  const city=active.state.result.design,sources:MaterialLoadSources=connected?{'municipal.generated':city.dailyGenerated,'municipal.residual':city.dailyResidual,'municipal.compostAllocated':city.dailyCompostFeed,'municipal.directLandfill':city.dailyDirectLandfill,'municipal.landfill':city.dailyLandfill,'fleet.transferLoad':transferLoad}:{}
  let effectiveLoad:number|null=null
  try{const candidate=connected?resolveMaterialLoad({kind:'stream',stream:load.source,share:materialFractionFromDraft(load.share)},sources):totalWaste;if(candidate!==null&&Number.isFinite(candidate)&&candidate>=0)effectiveLoad=candidate}catch{/* Missing sources remain unavailable, including for a zero share. */}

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
  let captured:MaterialPhysicalSettings|null=null
  let error = ""
  try {
    if(effectiveLoad===null)throw new RangeError('Material source unavailable.')
    const settings=materialPhysicalFromDraft({components,load:connected?load:initialMaterialLoad(),literalNames})
    result=finiteMaterialResult(characterizeWaste(effectiveLoad,settings.components))
    if(connected)captured=settings
  } catch(err) {error=err instanceof Error&&!/^(Material|Complete)/.test(err.message)?err.message:copy.invalid}
  useLayoutEffect(()=>active.materials.registerPhysical({
    read:()=>({input:captured,status:basis.status,token:JSON.stringify({raw:{components,load,literalNames},provenance:basis.snapshot})}),
    prepare:value=>{
      const next=materialPhysicalDraft(value),before=structuredClone({raw:{components,load,literalNames},provenance:basis.snapshot}),after={raw:{components:next.components,load:next.load,literalNames:next.literalNames},provenance:{origin:basis.origin,baseline:''}}
      const write=(snapshot:typeof before)=>{setComponents(snapshot.raw.components);setLoad(snapshot.raw.load);setLiteralNames(snapshot.raw.literalNames);basis.restore(snapshot.provenance)}
      return {nextToken:JSON.stringify(after),apply:()=>write(after),restore:()=>write(before)}
    }
  }))

  return (
    <div className="allocation-panel" data-oe-material-physical>
      <p className="eyebrow">{oeText("PHYSICAL CHARACTERIZATION")}</p>

      <h2>{oeText("Waste Characterization")}</h2>
      <ExpertProvenance id="composition" basis={basis} linked/>

      <p className="lab-description">{oeText("Define the composition and moisture content of raw municipal solid waste.")}</p>
      <div className="formula-note" data-oe-material-binding>
        <label htmlFor="material-load-source">{copy.source}</label>
        <select id="material-load-source" disabled={!connected} value={load.source} onChange={e=>setLoad(previous=>({...previous,source:e.target.value as MaterialLoadDraft['source']}))} style={{maxWidth:'100%',minHeight:44,padding:10}}>{MATERIAL_LOAD_STREAMS.map(stream=><option key={stream} value={stream}>{copy[stream]}</option>)}</select>
        <label htmlFor="material-load-share">{copy.share}</label><LocalizedNumberInput id="material-load-share" disabled={!connected} value={load.share} onValueChange={share=>setLoad(previous=>({...previous,share}))}/>
        <p>{connected?copy.connected:copy.independent}</p>
        <p data-oe-material-live-load data-value={effectiveLoad===null?'null':effectiveLoad} data-source={connected?load.source:'independent.wasteLab'}>{copy.load}: {effectiveLoad===null?'—':format(effectiveLoad)} t/day</p>
        <p>{copy.boundary}</p>
      </div>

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
              <tr key={component.name} data-oe-material-name={component.name}>
                <td data-oe-material-label="physical" data-name={component.name} data-literal={String(literalNames)}>{materialComponentLabel(component.name,literalNames,oeText)}</td>

                <td>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    id={`material-physical-${index}-fraction`}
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
                    id={`material-physical-${index}-moisture`}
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
                    <td>{materialComponentLabel(component.name,literalNames,oeText)}</td>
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
  names={components.map(row=>row.name)}
  literalNames={literalNames}
/>

<BiodegradabilityPanel
  components={result?.components ?? null}
  names={components.map(row=>row.name)}
  literalNames={literalNames}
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
        onClick={() => {setComponents(sakaryaComposition);setLiteralNames(false);basis.select('historical',{components:sakaryaComposition,load})}}
      >
        Load Sakarya composition
      </button>
    </div>
  )
}
