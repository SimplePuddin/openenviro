/* OE_M19_M20_BATCH */
import AccessibleChartTable from "./AccessibleChartTable"
import DeferredToolDisclosure from "./DeferredToolDisclosure"
import GasSensitivityDisclosure from "./GasSensitivityDisclosure"
import "./gasSensitivity.css"
import { chartCopy, chartPattern } from "../../../../packages/core/src/chartAccessibility"
/* OE_LOCALIZED_NUMBER_M1903 */
import LocalizedNumberInput, { LocalizedNumberHint } from "./LocalizedNumberInput"
import { parseCanonicalEngineeringNumber } from "../../../../packages/core/src/localizedNumber"
/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage, oeEngineeringMessage } from "../i18n/languageStore"
import { useLayoutEffect, useState } from "react"
import { useDashboardReport } from "./dashboardContext"
import { gasDashboardReport } from "../../../../packages/core/src/cityDashboard"
import { useCityWorkspace } from "./cityContext"
import { resolveGasWasteSchedule, type GasWasteSource, type GasWasteSnapshot } from "../../../../packages/core/src/gasWasteLink"
import { LANDGEM_REFERENCE_WARNING, GAS_POLICY_SCOPE_WARNING } from "../../../../packages/core/src/_scenarioComparisonBasis"
import { calculateGasScenario, sakaryaGasDefaults, type GasScenarioInput } from "../../../../packages/core/src/gasScenario"
import { projectLandfillSchedule } from "../../../../packages/core/src/landfillWaste"
import { sakaryaLandfillMaterials, type BuswellMaterial } from "../../../../packages/core/src/buswell"
import { BIOGENIC_METHANE_GWP } from "../../../../packages/core/src/climateImpact"
import { syntheticGasDefaults, syntheticGasMaterials } from "../../../../packages/core/src/syntheticExpertDefaults"
import ExpertProvenance from "./ExpertProvenance"
import { useExpertProvenance } from "./useExpertProvenance"
import {gasSettingsDraft,type GasSettings} from '../engineeringLabAdapters'

const loadTrace=()=>import('./MethaneTrace')
const traceTitle={tr:'Metan hangi yıllardan geliyor?',en:'Which years generated the methane?',de:'Aus welchen Jahren stammt das Methan?'}

function defaultDraft(historical=false) {
  const d=historical?sakaryaGasDefaults():syntheticGasDefaults(), p=d.projection, m=d.management, e=d.energy, c=d.climate
  return {
    baseYear:String(p.baseYear),population:String(p.basePopulation),growth:String(p.annualPopulationGrowth*100),start:String(p.startYear),end:String(p.endYear),rate:String(p.baseWasteRate),rateGrowth:String((p.annualWasteRateGrowth??0)*100),recycle:String(p.recyclingFraction*100),compost:String(p.compostFractionOfResidual*100),reject:String((p.compostRejectFraction??0)*100),days:String(p.daysInYear??365),
    k:String(d.decayRate),l0:String(d.methanePotential),fraction:String(d.methaneFraction*100),post:String(d.postClosureYears),
    collect:String(m.collectionFraction*100),oxidize:String(m.coverOxidationFraction*100),energyShare:String(m.energyFractionOfCollected*100),flare:String(m.flareDestructionFraction*100),collectionStart:String(d.collectionStartYear),collectionEnd:String(d.collectionEndYear),
    lhv:String(e.methaneLhvMJPerM3),capacity:String((e.installedCapacityKW??4000)/1000),availability:String(e.availabilityFraction*100),electrical:String(e.electricalEfficiency*100),thermal:String(e.thermalRecoveryEfficiency*100),heatUse:String(e.usefulHeatFraction*100),aux:String(e.parasiticFraction*100),destruction:String(e.methaneDestructionFraction*100),
    price:String(e.electricityPricePerMWh??0),heatPrice:String(e.usefulHeatPricePerMWh??0),variable:String(e.variableCostPerGrossMWh??0),fixed:String(e.fixedAnnualCost??0),
    density:String(c.methaneDensityKgPerM3),gwp:String(c.methaneGwp),grid:String(c.electricityDisplacementTCO2ePerMWh),heatFactor:String(c.heatDisplacementTCO2ePerMWh),extra:"0",baselineExtra:"0"
  }
}
export type GasDraft=ReturnType<typeof defaultDraft>
type Draft=GasDraft
type Field=[keyof Draft,string]
export type MaterialDraft={name:string;wetMass:string;moistureFraction:string;carbonFraction:string;hydrogenFraction:string;oxygenFraction:string;nitrogenFraction:string;biodegradationFraction:string}
const materialFields: [Exclude<keyof MaterialDraft,"name">,string][]=[["wetMass","Wet sample mass (t)"],["moistureFraction","Moisture (% wet)"],["carbonFraction","C (% dry)"],["hydrogenFraction","H (% dry)"],["oxygenFraction","O (% dry)"],["nitrogenFraction","N (% dry)"],["biodegradationFraction","Effective conversion (%)"]]
function materialDraft(m:BuswellMaterial):MaterialDraft {return {name:m.name,wetMass:String(m.wetMass),moistureFraction:String(m.moistureFraction*100),carbonFraction:String(m.carbonFraction*100),hydrogenFraction:String(m.hydrogenFraction*100),oxygenFraction:String(m.oxygenFraction*100),nitrogenFraction:String(m.nitrogenFraction*100),biodegradationFraction:String(m.biodegradationFraction*100)}}
function number(raw:string,label:string) {const v=parseCanonicalEngineeringNumber(raw);if(!Number.isFinite(v))throw new RangeError(`Enter a finite value for ${label}.`);return v}
function parseMaterial(m:MaterialDraft):BuswellMaterial {const n=(key:Exclude<keyof MaterialDraft,"name">)=>number(m[key],`${m.name}: ${key}`);return {name:m.name,wetMass:n("wetMass"),moistureFraction:n("moistureFraction")/100,carbonFraction:n("carbonFraction")/100,hydrogenFraction:n("hydrogenFraction")/100,oxygenFraction:n("oxygenFraction")/100,nitrogenFraction:n("nitrogenFraction")/100,biodegradationFraction:n("biodegradationFraction")/100}}
function inputFromDraft(d:Draft,materials:MaterialDraft[],potentialMode:GasScenarioInput["potentialMode"],source:GasWasteSource,landfillSnapshot:GasWasteSnapshot|null):GasScenarioInput {
  const n=(key:keyof Draft)=>number(d[key],key), pct=(key:keyof Draft)=>n(key)/100
  const waste=resolveGasWasteSchedule(source,()=>{
    const startYear=n("start"),endYear=n("end")
    if(endYear-startYear+1>200)throw new RangeError("The interactive lab supports at most 200 intake years.")
    return projectLandfillSchedule({baseYear:n("baseYear"),basePopulation:n("population"),annualPopulationGrowth:pct("growth"),startYear,endYear,baseWasteRate:n("rate"),annualWasteRateGrowth:pct("rateGrowth"),recyclingFraction:pct("recycle"),compostFractionOfResidual:pct("compost"),compostRejectFraction:pct("reject"),daysInYear:n("days")}).rows
  },landfillSnapshot)
  return {waste,materials:materials.map(parseMaterial),potentialMode,methanePotential:potentialMode==="manual"?n("l0"):0,methaneFraction:potentialMode==="manual"?pct("fraction"):.5,decayRate:n("k"),postClosureYears:n("post"),
    management:{collectionFraction:pct("collect"),coverOxidationFraction:pct("oxidize"),energyFractionOfCollected:pct("energyShare"),flareDestructionFraction:pct("flare"),energyDestructionFraction:pct("destruction")},collectionStartYear:n("collectionStart"),collectionEndYear:n("collectionEnd"),
    energy:{methaneLhvMJPerM3:n("lhv"),installedCapacityKW:n("capacity")*1000,availabilityFraction:pct("availability"),electricalEfficiency:pct("electrical"),thermalRecoveryEfficiency:pct("thermal"),usefulHeatFraction:pct("heatUse"),parasiticFraction:pct("aux"),methaneDestructionFraction:pct("destruction"),electricityPricePerMWh:n("price"),usefulHeatPricePerMWh:n("heatPrice"),variableCostPerGrossMWh:n("variable"),fixedAnnualCost:n("fixed")},
    climate:{methaneDensityKgPerM3:n("density"),methaneGwp:n("gwp"),electricityDisplacementTCO2ePerMWh:n("grid"),heatDisplacementTCO2ePerMWh:n("heatFactor")},additionalProjectTCO2ePerYear:n("extra"),additionalBaselineTCO2ePerYear:n("baselineExtra")}
}
const fmt=(v:number|null,digits=2)=>v===null||!Number.isFinite(v)?"—":v.toLocaleString(oeLocale(),{maximumFractionDigits:digits})
const mm=(v:number)=>`${fmt(v/1e6,3)} Mm³`
const pct=(v:number|null)=>v===null?"—":`${fmt(v*100)}%`
function Stats({items}:{items:{label:string;value:string;unit?:string}[]}){
  useOpenEnviroLanguage();
return <div className="lab-grid" aria-live="polite">{items.map(r=><div className="lab-stat" key={r.label}><small>{oeText(r.label)}</small><h3>{r.value}</h3>{r.unit&&<p>{oeText(r.unit)}</p>}</div>)}</div>}
type Scenario=ReturnType<typeof calculateGasScenario>
type Series={label:string;color:string;values:number[]}
function Trend({rows,series,selected,closure,unit}:{rows:Scenario["rows"];series:Series[];selected:number;closure:number;unit:string}){
  const language=useOpenEnviroLanguage();
  const values=series.flatMap(s=>s.values), low=Math.min(0,...values), high=Math.max(0,...values), span=high-low||1
  const x=(year:number)=>60+(year-rows[0].year)/Math.max(1,rows[rows.length-1].year-rows[0].year)*562
  const y=(v:number)=>185-(v-low)/span*151
  const idx=rows.findIndex(r=>r.year===selected)
  return <><svg viewBox="0 0 640 220" style={{width:"100%",maxWidth:780}} role="img" aria-label={`${unit}: ${series.map(s=>oeText(oeEngineeringMessage(s.label))).join(", ")}, ${rows[0].year}–${rows[rows.length-1].year}`}>
    {rows.at(-1)!.year>closure&&<rect x={x(closure)} y="25" width={622-x(closure)} height="160" fill="var(--oe-c-64748b,#64748b)" fillOpacity=".12"/>}
    {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="60" x2="622" y1={y(low+span*f)} y2={y(low+span*f)} stroke="var(--oe-c-45614f,#45614f)" strokeDasharray="3 4"/><text x="54" y={y(low+span*f)+3} textAnchor="end" fontSize="10" fill="currentColor">{fmt(low+span*f,2)}</text></g>)}
    <line x1="60" x2="622" y1={y(0)} y2={y(0)} stroke="var(--oe-c-aabdb0,#aabdb0)"/>
    {series.map((s,i)=><path key={s.label} d={s.values.map((v,i)=>`${i?"L":"M"}${x(rows[i].year)} ${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={chartPattern(i).dashArray}/>)}
    <line x1={x(selected)} x2={x(selected)} y1="25" y2="185" stroke="var(--oe-c-e7eee9,#e7eee9)" strokeDasharray="4 4"/>
    {idx>=0&&series.map(s=><circle key={s.label} cx={x(selected)} cy={y(s.values[idx])} r="4" fill={s.color} stroke="var(--oe-c-e7eee9,#e7eee9)"/>)}
    <text x="60" y="15" fontSize="11" fill="currentColor">{oeText(unit)}</text><text x="622" y="15" fontSize="11" textAnchor="end" fill="currentColor">{oeText("Selected: ")}{selected}</text>
    <text x="60" y="205" fontSize="11" fill="currentColor">{rows[0].year}</text><text x="622" y="205" fontSize="11" textAnchor="end" fill="currentColor">{rows.at(-1)!.year}</text>
  </svg><div style={{display:"flex",gap:16,flexWrap:"wrap"}}>{series.map((s,i)=><span key={s.label} style={{fontSize:".85rem"}}><span aria-hidden="true" style={{color:s.color}}>● </span>{oeText(oeEngineeringMessage(s.label))} ({chartCopy(language,chartPattern(i).label)})</span>)}</div><p className="lab-description">{oeText("Shaded region: after last waste acceptance year.")}</p><AccessibleChartTable caption={`${unit}: ${series.map(s=>oeText(oeEngineeringMessage(s.label))).join(", ")}`} years={rows.map(r=>r.year)} selectedYear={selected} series={series.map(s=>({label:`${oeText(oeEngineeringMessage(s.label))} (${unit})`,values:s.values}))}/></>
}
function Flow({row}:{row:Scenario["rows"][number]}){
  useOpenEnviroLanguage();

  const m=row.management, total=m.generatedMethane
  const pieces=[{label:"Destroyed in engine or flare",v:m.destroyedMethane,color:"var(--oe-c-83dba0,#83dba0)"},{label:"Cover oxidation",v:m.oxidizedMethane,color:"var(--oe-c-60a5fa,#60a5fa)"},{label:"Atmospheric methane",v:m.emittedMethane,color:"var(--oe-c-d6a477,#d6a477)"}]
  return <><svg viewBox="0 0 640 205" role="img" aria-label={oeText("Methane flow after generator constraints")} style={{width:"100%",maxWidth:780}}>
    <rect x="215" y="5" width="210" height="44" rx="6" fill="var(--oe-c-19271e,#19271e)" stroke="var(--oe-c-83dba0,#83dba0)"/><text x="320" y="22" textAnchor="middle" fontSize="11" fill="currentColor">{oeText("Generated CH₄")}</text><text x="320" y="39" textAnchor="middle" fontSize="13" fill="currentColor">{mm(total)}</text>
    <path d="M320 49 V69 H160 V84 M320 69 H480 V84" fill="none" stroke="var(--oe-c-aabdb0,#aabdb0)"/>
    {[{x:35,label:"Collected methane",v:m.collectedMethane,c:"var(--oe-c-83dba0,#83dba0)"},{x:355,label:"Uncollected methane",v:m.uncollectedMethane,c:"var(--oe-c-d6a477,#d6a477)"}].map(z=><g key={z.label}><rect x={z.x} y="84" width="250" height="42" rx="5" fill="var(--oe-c-19271e,#19271e)" stroke={z.c}/><text x={z.x+125} y="100" textAnchor="middle" fontSize="11" fill={z.c}>{oeEngineeringMessage(z.label)}</text><text x={z.x+125} y="117" textAnchor="middle" fontSize="12" fill="currentColor">{mm(z.v)}</text></g>)}
    <path d="M160 126 V143 H80 V156 M160 143 H240 V156 M480 126 V143 H400 V156 M480 143 H560 V156" stroke="var(--oe-c-aabdb0,#aabdb0)" fill="none"/>
    {[{x:5,label:"Engine feed",v:m.energyFeedMethane},{x:165,label:"Flare feed",v:m.flareFeedMethane},{x:325,label:"Oxidation",v:m.oxidizedMethane},{x:485,label:"Fugitive",v:m.fugitiveMethane}].map(z=><g key={z.label}><rect x={z.x} y="156" width="150" height="44" rx="4" fill="var(--oe-c-19271e,#19271e)" stroke="var(--oe-c-537565,#537565)"/><text x={z.x+75} y="173" textAnchor="middle" fontSize="10" fill="currentColor">{oeEngineeringMessage(z.label)}</text><text x={z.x+75} y="190" textAnchor="middle" fontSize="12" fill="currentColor">{mm(z.v)}</text></g>)}
  </svg><div style={{display:"flex",height:24,background:"var(--oe-c-304639,#304639)",borderRadius:6,overflow:"hidden"}}>{pieces.map(p=><div key={p.label} style={{width:`${total>0?p.v/total*100:0}%`,background:p.color}}/>)}</div>{pieces.map(p=><p key={p.label} style={{margin:"8px 0"}}><span style={{color:p.color}}>● </span>{oeEngineeringMessage(p.label)}: {mm(p.v)} ({total>0?pct(p.v/total):"—"})</p>)}<p className="lab-description">{oeText("Device slip is included in atmospheric methane, not in destroyed methane.")}</p></>
}

export default function GasLab({landfillSnapshot}:{landfillSnapshot:GasWasteSnapshot|null}){
  const lang=useOpenEnviroLanguage()

  const {state,engineering}=useCityWorkspace()
  const connected=state.mode==="connected"
  const [localSource,setSource]=useState<GasWasteSource>("manual")
  const source:GasWasteSource=connected?"landfill-builder":localSource
  const [draft,setDraft]=useState(()=>defaultDraft())
  const [materials,setMaterials]=useState(()=>syntheticGasMaterials().map(materialDraft))
  const [mode,setMode]=useState<GasScenarioInput["potentialMode"]>("manual")
  const [year,setYear]=useState(2051)
  const basis=useExpertProvenance({draft,materials,mode})
  let r:Scenario|null=null,error=""
  let sensitivityInput:GasScenarioInput|null=null
  try{sensitivityInput=inputFromDraft(draft,materials,mode,source,landfillSnapshot);r=calculateGasScenario(sensitivityInput)}catch(e){error=e instanceof Error?e.message:"Invalid gas scenario."}
  useLayoutEffect(()=>engineering.registerGas({
    read:()=>{
      const i=r?sensitivityInput:null
      const input:GasSettings|null=i?{materials:i.materials,potentialMode:i.potentialMode,methanePotential:i.methanePotential,methaneFraction:i.methaneFraction,decayRate:i.decayRate,postClosureYears:i.postClosureYears,management:i.management,collectionStartYear:i.collectionStartYear,collectionEndYear:i.collectionEndYear,energy:{...i.energy,installedCapacityKW:i.energy.installedCapacityKW!,electricityPricePerMWh:i.energy.electricityPricePerMWh!,usefulHeatPricePerMWh:i.energy.usefulHeatPricePerMWh!,variableCostPerGrossMWh:i.energy.variableCostPerGrossMWh!,fixedAnnualCost:i.energy.fixedAnnualCost!},climate:i.climate,additionalProjectTCO2ePerYear:i.additionalProjectTCO2ePerYear,additionalBaselineTCO2ePerYear:i.additionalBaselineTCO2ePerYear}:null
      return {input,status:basis.status,token:JSON.stringify({draft,materials,mode,localSource,provenance:basis.snapshot})}
    },
    prepare:value=>{
      const next=gasSettingsDraft(draft,value),original={draft:{...draft},materials:materials.map(m=>({...m})),provenance:{...basis.snapshot}}
      return {nextToken:JSON.stringify({draft:next.draft,materials:next.materials,mode:next.mode,localSource,provenance:{...original.provenance,baseline:''}}),
        apply:()=>{setDraft(next.draft);setMaterials(next.materials);setMode(next.mode);basis.markEdited()},
        restore:()=>{setDraft(original.draft);setMaterials(original.materials);setMode(mode);basis.restore(original.provenance)}}
    }
  }))
  useDashboardReport(gasDashboardReport(r,landfillSnapshot?.capacityAdequate===true,error))
  const selected=r?Math.max(r.gas.startYear,Math.min(year,r.gas.endYear)):year
  const row=r?.rows[selected-(r?.gas.startYear??0)]
  const fields=(items:Field[]) => <div className="lab-grid">{items.map(([key,label])=><div key={key}><label htmlFor={`gas-${key}`}>{oeText(label)}</label><LocalizedNumberInput id={`gas-${key}`} value={draft[key]} onValueChange={value=>setDraft(old=>({...old,[key]:value}))}/></div>)}</div>
  const reset=()=>{setSource("manual");setDraft(defaultDraft(true));setMaterials(sakaryaLandfillMaterials(1).map(materialDraft));setMode("manual");setYear(2061);basis.select('historical',{draft:defaultDraft(true),materials:sakaryaLandfillMaterials(1).map(materialDraft),mode:'manual'})}
  return <section className="lab" id="gas-lab">
    <p className="eyebrow">{oeText("LAB 06")}</p><h2>{oeText("Gas Simulator")}</h2>
    <ExpertProvenance id="gas" basis={basis} linked={source!=='manual'}/>
    <div className="formula-note" data-oe-gas-reference-status="OPEN_REFERENCE_DISCREPANCY"><p>{LANDGEM_REFERENCE_WARNING}</p><p>{GAS_POLICY_SCOPE_WARNING}</p></div>
    <LocalizedNumberHint /><p className="lab-description">{oeText("Connect waste chemistry, annual gas generation, methane management, combined heat and power, and climate screening.")}</p>
    <div className="lab-actions"><button type="button" data-oe-expert-reference="gas" disabled={connected} onClick={reset}>{oeText("Load Sakarya 2031–2060")}</button><button type="button" onClick={()=>setDraft(old=>({...old,collect:"0"}))}>{oeText("No collection")}</button><button type="button" onClick={()=>setDraft(old=>({...old,capacity:"0"}))}>{oeText("Flare only")}</button></div>
    {connected&&<p className="formula-note">Connected City: annual planned wet waste from the shared Landfill Builder result. Gas parameters remain editable. Review collection dates for a changed operating period.</p>}
    <label htmlFor="gas-waste-source">Waste schedule source</label>
    <select id="gas-waste-source" value={source} disabled={connected} onChange={e=>setSource(e.target.value as GasWasteSource)} style={{background:"var(--oe-c-101914,#101914)",color:"var(--oe-c-e7eee9,#e7eee9)",border:"1px solid var(--oe-c-45614f,#45614f)",borderRadius:6,padding:10,maxWidth:"100%",font:"inherit"}}>
      <option value="manual">Manual projection</option>
      <option value="landfill-builder">Landfill Builder - live annual waste</option>
    </select>
    {source==="manual" ? <details className="formula-note"><summary>{oeText("Waste projection — manual inputs")}</summary>{fields([["baseYear","Population reference year"],["population","Reference population"],["growth","Population growth (%/year)"],["start","Opening year"],["end","Last intake year"],["rate","Waste rate (kg/person/day)"],["rateGrowth","Waste rate growth (%/year)"],["days","Days per represented year"],["recycle","Recycling (% total)"],["compost","Compost (% residual)"],["reject","Compost rejects (% allocated waste)"]])}<p>Manual projection uses the same annual waste accounting as Landfill Builder. Chemistry is specified independently of diversion rates.</p></details> : <div className="formula-note" aria-live="polite">
      <h3>Linked baseline intake schedule</h3>
      {landfillSnapshot===null ? <p className="error-message">Correct the Landfill Builder scenario first. No manual fallback is used.</p> : <>
        <Stats items={[{label:"Opening year",value:String(landfillSnapshot.waste[0].year)},{label:"Last intake year",value:String(landfillSnapshot.waste.at(-1)!.year)},{label:"Annual records",value:String(landfillSnapshot.waste.length)},{label:"Total planned intake",value:fmt(landfillSnapshot.waste.reduce((s,z)=>s+z.annualLandfill,0)),unit:"tonnes wet waste"}]}/>
        {!landfillSnapshot.capacityAdequate&&<p className="error-message">Landfill capacity is insufficient. Gas estimates assume all planned waste is accepted; no capacity-based truncation or diversion is modeled.</p>}
        <details><summary>Transferred annual waste schedule</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Year")}</th><th>Deposited wet waste (t/year)</th></tr></thead><tbody>{landfillSnapshot.waste.map(w=><tr key={w.year}><td>{w.year}</td><td>{fmt(w.annualLandfill)}</td></tr>)}</tbody></table></div></details>
      </>}
      <p>Live baseline annual wet waste, including modeled compost rejects. No soil, airspace, stress-test scenario or compost amendment is transferred. Chemistry and gas-management parameters remain local; review representative chemistry and collection dates if the landfill inputs change.</p>
      <a href="#landfill-lab">Edit Landfill Builder</a>
    </div>}
    <h3>{oeText("01 — Methane potential")}</h3><p className="lab-description">{oeText("Representative deposited wet waste sample. No compost amendment. CHON fractions are on a dry basis; conversion is a screening assumption.")}</p>
    <div className="lab-actions"><button type="button" onClick={()=>setMaterials(sakaryaLandfillMaterials(1,0).map(materialDraft))}>{oeText("Inert ash reference")}</button><button type="button" onClick={()=>setMaterials(sakaryaLandfillMaterials(1,.5).map(materialDraft))}>{oeText("Upper ash reference")}</button></div>
    <details className="formula-note"><summary>{oeText("Edit representative waste chemistry (")}{materials.length}{oeText(" materials)")}</summary>
      {materials.map((m,i)=><div key={i} style={{borderBottom:"1px solid var(--oe-c-45614f,#45614f)",padding:"12px 0"}}><label htmlFor={`gas-material-${i}`}>{oeText("Material name")}</label><input id={`gas-material-${i}`} value={m.name} onChange={e=>setMaterials(old=>old.map((z,j)=>j===i?{...z,name:e.target.value}:z))}/><div className="lab-grid">{materialFields.map(([key,label])=><div key={key}><label htmlFor={`gas-material-${i}-${key}`}>{oeText(label)}</label><LocalizedNumberInput id={`gas-material-${i}-${key}`} value={m[key]} onValueChange={value=>setMaterials(old=>old.map((z,j)=>j===i?{...z,[key]:value}:z))}/></div>)}</div><button type="button" disabled={materials.length<=1} onClick={()=>setMaterials(old=>old.filter((_,j)=>j!==i))}>{oeText("Remove material")}</button></div>)}
      <button type="button" disabled={materials.length>=20} onClick={()=>setMaterials(old=>[...old,{name:`New material ${old.length+1}`,wetMass:"0",moistureFraction:"50",carbonFraction:"40",hydrogenFraction:"6",oxygenFraction:"40",nitrogenFraction:"1",biodegradationFraction:"50"}])}>{oeText("Add material")}</button>
    </details>
    {r&&<><Stats items={[{label:"Buswell methane potential",value:fmt(r.potential.methanePotential),unit:"Nm³/t wet"},{label:"Buswell CO₂ potential",value:fmt(r.potential.carbonDioxidePotential),unit:"Nm³/t wet"},{label:"Theoretical methane share",value:pct(r.potential.methaneFraction)},{label:"Representative sample",value:fmt(r.potential.totalWetMass,4),unit:"t wet"}]}/><details className="formula-note"><summary>{oeText("Potential contribution by material")}</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th>{oeText("Material")}</th><th>{oeText("Wet share")}</th><th>{oeText("CH₄ (Nm³/t mixture)")}</th><th>{oeText("CO₂ (Nm³/t mixture)")}</th></tr></thead><tbody>{r.potential.components.map(z=><tr key={z.name}><td>{z.name}</td><td>{pct(z.wetMass/r.potential.totalWetMass)}</td><td>{fmt(z.methaneVolume/r.potential.totalWetMass)}</td><td>{fmt(z.carbonDioxideVolume/r.potential.totalWetMass)}</td></tr>)}</tbody></table></div></details></>}
    <h3>{oeText("02 — Gas generation")}</h3><label htmlFor="gas-potential-source">{oeText("FOD methane potential source")}</label><select id="gas-potential-source" value={mode} onChange={e=>setMode(e.target.value as GasScenarioInput["potentialMode"])} style={{background:"var(--oe-c-101914,#101914)",color:"var(--oe-c-e7eee9,#e7eee9)",border:"1px solid var(--oe-c-45614f,#45614f)",borderRadius:6,padding:10,maxWidth:"100%",font:"inherit"}}><option value="manual">{oeText("Manual L0 and methane fraction")}</option><option value="buswell">{oeText("Use Buswell potential and gas composition")}</option></select>
    {mode==="manual"&&fields([["l0","Methane potential L0 (m³/t wet)"],["fraction","Methane in generated gas (% volume)"]])}{fields([["k","Decay constant k (1/year)"],["post","Post-closure years (0–200)"]])}<p className="lab-description">{oeText("LandGEM 3.02-style annual estimates, nominal 8,760 hours/year. Using Buswell is a theoretical screening alternative, not calibration to measured landfill yield. All gas-volume inputs must use compatible reference conditions.")}</p>
    <details className="formula-note" open><summary>{oeText("03 — Methane management")}</summary>{fields([["collect","Effective collection (%)"],["oxidize","Cover oxidation (% uncollected)"],["energyShare","Candidate engine feed (% collected)"],["flare","Flare destruction (%)"],["collectionStart","First collection year"],["collectionEnd","Last collection year"]])}</details>
    <details className="formula-note" open><summary>{oeText("04 — Energy recovery")}</summary>{fields([["capacity","Installed electrical capacity (MW)"],["availability","Availability (%)"],["electrical","Electrical efficiency (% LHV)"],["thermal","Heat recovery (% LHV)"],["heatUse","Useful fraction of recovered heat (%)"],["aux","Internal electricity (% gross)"],["destruction","Running engine methane destruction (%)"],["lhv","Methane LHV (MJ/m³)"]])}<p>{oeText("Unprocessed candidate methane is sent to a flare with assumed sufficient capacity. No gas storage; uniform annual gas supply.")}</p><details><summary>{oeText("Illustrative operating economics (common currency unit)")}</summary>{fields([["price","Electricity price (CU/MWh)"],["heatPrice","Useful heat price (CU/MWh)"],["variable","Variable cost (CU/gross MWh)"],["fixed","Fixed cost (CU/year)"]])}<p>{oeText("Fixed costs apply to each modeled year; no capital expenditure, financing or discounted cash flow.")}</p></details></details>
    <details className="formula-note" open><summary>{oeText("05 — Climate impact")}</summary><div className="lab-actions">{[["AR6 corrected GWP100",BIOGENIC_METHANE_GWP.ar6Corrected2025.years100],["AR6 corrected GWP20",BIOGENIC_METHANE_GWP.ar6Corrected2025.years20],["AR6 published GWP100",BIOGENIC_METHANE_GWP.ar6Published2021.years100],["AR6 published GWP20",BIOGENIC_METHANE_GWP.ar6Published2021.years20]].map(([label,v])=><button type="button" key={label} onClick={()=>setDraft(old=>({...old,gwp:String(v)}))}>{oeText(String(label))}</button>)}</div>{fields([["gwp","Biogenic methane GWP (kg CO₂e/kg CH₄)"],["density","Methane density (kg/m³)"],["grid","Displaced electricity (tCO₂e/MWh)"],["heatFactor","Displaced useful heat (tCO₂e/MWh)"],["extra","Other project emissions (tCO₂e/year)"],["baselineExtra","Other baseline emissions (tCO₂e/year)"]])}<p>{oeText("Displaced energy is a separate comparative benefit. Additional emissions and GWP must share the same accounting basis. Default electricity factor is illustrative, not a country-specific factor.")}</p></details>
    {error&&<p role="alert" className="error-message">{oeEngineeringMessage(error)}</p>}
    {r&&row&&<>
      {r.warnings.map(w=><p key={w} className="formula-note">{oeEngineeringMessage(w)}</p>)}
      <div className="result" aria-live="polite"><small>{oeText("Peak generated landfill gas · ")}{r.gas.peak?.year??oeEngineeringMessage("No generation")}</small><h2>{mm(r.gas.peak?.totalGasVolume??0)}{oeText("/year")}</h2><p>{fmt(r.gas.totalAcceptedMass)}{oeText(" tonnes accepted · ")}{r.gas.startYear}–{r.gas.closureYear}</p></div>
      <Stats items={[{label:"FOD methane potential",value:fmt(r.gas.methanePotential),unit:"m³/t wet"},{label:"FOD methane fraction",value:pct(mode==="buswell"?r.potential.methaneFraction:r.gas.methaneFraction)},{label:"Ultimate CH₄ potential",value:mm(r.gas.ultimateMethanePotential)},{label:"Modeled cumulative CH₄",value:mm(r.gas.cumulativeMethaneVolume)}]}/>
      {sensitivityInput&&<GasSensitivityDisclosure input={sensitivityInput} year={selected}/>}
      <h3>{oeText("Annual generation and emissions")}</h3><label htmlFor="gas-simulation-year">{oeText("Simulation year: ")}{selected}</label><input id="gas-simulation-year" type="range" min={r.gas.startYear} max={r.gas.endYear} step="1" value={selected} onChange={e=>setYear(Number(e.target.value))}/>
      <DeferredToolDisclosure id="methane-trace" className="formula-note oe-sensitivity" label={selected+' · '+traceTitle[lang]}
        load={loadTrace} panelProps={{result:r,year:selected,source,assumptions:basis.status,potential:mode,
          capacity:source==='manual'?null:landfillSnapshot?.capacityAdequate??null}}/>
      <Trend rows={r.rows} selected={selected} closure={r.gas.closureYear} unit={oeText("Million m³/year")} series={[{label:"Total generated gas",color:"var(--oe-c-60a5fa,#60a5fa)",values:r.rows.map(z=>z.gas.totalGasVolume/1e6)},{label:"Generated methane",color:"var(--oe-c-83dba0,#83dba0)",values:r.rows.map(z=>z.gas.methaneVolume/1e6)},{label:"Emitted methane",color:"var(--oe-c-d6a477,#d6a477)",values:r.rows.map(z=>z.management.emittedMethane/1e6)}]}/>
      <Stats items={[{label:"Accepted waste",value:fmt(row.gas.acceptedMass),unit:"t/year"},{label:"Generated methane",value:mm(row.gas.methaneVolume)+"/year"},{label:"Generated CO₂",value:mm(row.gas.carbonDioxideVolume)+"/year"},{label:"Equivalent total gas flow",value:fmt(row.gas.totalGasVolumePerHour),unit:"m³/hour"}]}/>
      <h3>{oeText("Methane balance — ")}{selected}</h3><Flow row={row}/><Stats items={[{label:"Collected methane",value:mm(row.management.collectedMethane)},{label:"Methane routed back to flare",value:mm(row.methaneReroutedToFlare)},{label:"Device methane slip",value:mm(row.management.collectedSlipMethane)},{label:"Atmospheric CH₄",value:fmt(row.climate.emittedMethaneTonnes),unit:"t/year"}]}/>
      <h3>{oeText("Electricity and heat")}</h3><Trend rows={r.rows} selected={selected} closure={r.gas.closureYear} unit={oeText("GWh/year")} series={[{label:"Gross electricity",color:"var(--oe-c-60a5fa,#60a5fa)",values:r.rows.map(z=>z.energy.grossElectricityMWh/1000)},{label:"Net electricity",color:"var(--oe-c-83dba0,#83dba0)",values:r.rows.map(z=>z.energy.netElectricityMWh/1000)},{label:"Useful heat",color:"var(--oe-c-d6a477,#d6a477)",values:r.rows.map(z=>z.energy.usefulHeatMWh/1000)}]}/>
      <Stats items={[{label:"Gross electricity",value:fmt(row.energy.grossElectricityMWh),unit:"MWh/year"},{label:"Net electricity",value:fmt(row.energy.netElectricityMWh),unit:"MWh/year"},{label:"Useful heat",value:fmt(row.energy.usefulHeatMWh),unit:"MWh/year"},{label:"Capacity factor",value:pct(row.energy.capacityFactor)},{label:"Annual operating margin",value:fmt(row.energy.operatingMargin),unit:"CU/year"},{label:"Cumulative net electricity",value:fmt(r.energy.totals.netElectricityMWh/1000),unit:"GWh"}]}/>
      <h3>{oeText("Climate comparison")}</h3><Trend rows={r.rows} selected={selected} closure={r.gas.closureYear} unit={oeText("Thousand tCO₂e/year")} series={[{label:"Baseline emissions",color:"var(--oe-c-8794a5,#8794a5)",values:r.rows.map(z=>z.climate.baselineEmissionsTCO2e/1000)},{label:"Project emissions",color:"var(--oe-c-d6a477,#d6a477)",values:r.rows.map(z=>z.climate.projectEmissionsTCO2e/1000)},{label:"Net modeled benefit",color:"var(--oe-c-83dba0,#83dba0)",values:r.rows.map(z=>z.climate.netClimateBenefitTCO2e/1000)}]}/>
      <Stats items={[{label:"Baseline emissions",value:fmt(row.climate.baselineEmissionsTCO2e),unit:"tCO₂e/year"},{label:"Project emissions",value:fmt(row.climate.projectEmissionsTCO2e),unit:"tCO₂e/year"},{label:"Energy displacement benefit",value:fmt(row.climate.avoidedEnergyTCO2e),unit:"tCO₂e/year"},{label:"Net modeled climate benefit",value:fmt(row.climate.netClimateBenefitTCO2e),unit:"tCO₂e/year"},{label:"Cumulative net climate benefit",value:fmt(r.climate.totals.netClimateBenefitTCO2e),unit:"tCO₂e"},{label:"Cumulative methane reduction",value:pct(r.climate.totals.methaneReductionFraction)}]}/>
      <details className="formula-note"><summary>{oeText("Climate accounting sensitivity (same physical schedule)")}</summary><div className="allocation-table-wrapper" role="region" tabIndex={0} aria-label={oeText("Climate accounting sensitivity (same physical schedule)")}><table className="allocation-table"><caption>{oeText("Climate accounting sensitivity (same physical schedule)")}</caption><thead><tr><th scope="col">{oeText("Scenario")}</th><th scope="col">GWP</th><th scope="col">{oeText("Net benefit (tCO₂e)")}</th></tr></thead><tbody>{r.sensitivities.map(z=><tr key={z.name}><td>{oeEngineeringMessage(z.name)}</td><td>{fmt(z.assumptions.methaneGwp)}</td><td>{fmt(z.totals.netClimateBenefitTCO2e)}</td></tr>)}</tbody></table></div></details>
      <details className="formula-note"><summary>{oeText("Complete annual results (")}{r.rows.length}{oeText(" years)")}</summary><div className="allocation-table-wrapper" role="region" tabIndex={0} aria-label={oeText("Complete annual results")}><table className="allocation-table"><caption>{oeText("Complete annual results")}</caption><thead><tr>{["Year","Accepted (t)","CH₄ generated (m³)","CH₄ collected (m³)","CH₄ emitted (t)","Net electricity (MWh)","Useful heat (MWh)","Net climate benefit (tCO₂e)"].map(h=><th key={h} scope="col">{oeEngineeringMessage(h)}</th>)}</tr></thead><tbody>{r.rows.map(z=><tr key={z.year}><th scope="row">{z.year}</th><td>{fmt(z.gas.acceptedMass)}</td><td>{fmt(z.gas.methaneVolume)}</td><td>{fmt(z.management.collectedMethane)}</td><td>{fmt(z.climate.emittedMethaneTonnes)}</td><td>{fmt(z.energy.netElectricityMWh)}</td><td>{fmt(z.energy.usefulHeatMWh)}</td><td>{fmt(z.climate.netClimateBenefitTCO2e)}</td></tr>)}</tbody></table></div></details>
    </>}
    <div className="formula-note"><h3>{oeText("Model boundaries")}</h3><p>{oeText("Educational screening only. Buswell theoretical yield is not measured gas generation. No site-specific kinetic calibration, gas extraction network design, equipment specification, permitting, life-cycle assessment or carbon-credit certification. Biogenic CO₂ and other greenhouse gases are excluded unless separately entered. Sources: ENVE307 Sakarya 6.4; EPA LandGEM 3.02; EPA Subpart HH; IPCC AR6 WGI Table 7.15 and errata.")}</p></div>
  </section>
}
