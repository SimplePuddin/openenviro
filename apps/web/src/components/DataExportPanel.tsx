/* OE_PRESENTATION_V1 */
import { oeText, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useRef, useState } from "react"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import DeferredToolDisclosure from "./DeferredToolDisclosure"
import "./dataExport.css"

type Props={scenario:CityScenario;dirty:boolean;records:readonly {id:string;label:string;scenario:CityScenario}[]}
function download(content:string|Uint8Array,mime:string,filename:string){
  const blob=new Blob([typeof content==="string"?content:new Uint8Array(content).buffer],{type:mime})
  const url=URL.createObjectURL(blob),a=document.createElement("a")
  try{a.href=url;a.download=filename;document.body.appendChild(a);a.click()}finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
const loadEngineeringReport=()=>import("./EngineeringReportPanel")
const datasets=["Summary","Inputs","Annual waste","Airspace","Gas energy climate","Notes and warnings"]
export default function DataExportPanel({scenario,dirty,records}:Props){
  const language=useOpenEnviroLanguage();
  const t=(en:string,tr:string,de:string)=>language==="tr"?tr:language==="de"?de:en;

  const [source,setSource]=useState("active"),[table,setTable]=useState("Annual waste"),[status,setStatus]=useState(""),[error,setError]=useState("")
  const selected=source==="active"?undefined:records.find(r=>`saved:${r.id}`===source)
  const available=source==="active"||!!selected
  const label=selected?.label??scenario.name
  const exportLock=useRef(false),[busy,setBusy]=useState(false)
  async function run(format:"xlsx"|"csv"|"json"|"formula"){
    if(exportLock.current||!available)return
    exportLock.current=true;setBusy(true);setStatus("");setError("")
    try{
      if(!available)throw Error("Selected record is no longer available. Choose a scenario.")
      const {createEngineeringExport,encodeCsv,encodeEngineeringJson,exportFilename}=await import("../../../../packages/core/src/dataExport")
      if(format==="formula"){
        const {encodeFormulaWorkbook}=await import("../../../../packages/core/src/formulaWorkbook")
        download(encodeFormulaWorkbook(selected?.scenario??scenario,label),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",exportFilename(label,"formula.xlsx"))
        setStatus(t("Formula workbook download requested.","Formüllü çalışma kitabı indirme isteği gönderildi.","Download der Formelarbeitsmappe angefordert."));return;
      }
      const result=createEngineeringExport(selected?.scenario??scenario,label)
      if(format==="xlsx"){
        const {encodeXlsx}=await import("../../../../packages/core/src/xlsxExport")
        download(encodeXlsx(result.tables),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",exportFilename(label,"results.xlsx"))
      }
      else if(format==="json")download(encodeEngineeringJson(result),"application/json;charset=utf-8",exportFilename(label,"results.json"))
      else {const dataset=result.tables.find(t=>t.name===table);if(!dataset)throw Error("Unknown dataset");download(encodeCsv(dataset),"text/csv;charset=utf-8",exportFilename(label,table.toLowerCase().replaceAll(" ","-")+".csv"))}
      setStatus(`Download requested for ${label}. ${result.gasAvailable?"":"Gas data unavailable: review Summary and Notes and warnings."}`)
    }catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{exportLock.current=false;setBusy(false)}
  }
  return <section id="data-export" className="oe-export" aria-labelledby="oe-export-title">
    <p className="eyebrow">{oeText("DATA INTEROPERABILITY / V1")}</p><h3 id="oe-export-title">{oeText("Export Engineering Results")}</h3>
    <p>{oeText("Recalculate applied or saved city inputs on the same fixed reference engineering basis as Scenario Comparison. This is not an export of live individual lab settings.")}</p>
    <label htmlFor="oe-export-source">{oeText("Scenario source")}</label><select id="oe-export-source" disabled={busy} value={available?source:""} onChange={e=>{setSource(e.target.value);setError("");setStatus("")}}>
      {!available&&<option value="" disabled>{oeText("Choose a scenario")}</option>}<option value="active">{oeText("Applied city scenario")}</option>{records.map(r=><option key={r.id} value={`saved:${r.id}`}>{r.label}</option>)}
    </select>
    {dirty&&source==="active"&&<p role="status" className="oe-export-note">{oeText("Unapplied edits are excluded. Results use the last applied scenario.")}</p>}
    <div className="oe-export-grid">
      <article><h4>{oeText("Excel workbook (.xlsx)")}</h4><p>{oeText("Six worksheets, numeric cells, frozen headers and filters.")}</p><button type="button" data-oe-reference-download="xlsx" disabled={!available||busy} onClick={()=>{void run("xlsx")}}>{oeText("Download Excel")}</button></article>
      <article><h4>{t("Formula workbook (.xlsx)","Formüllü çalışma kitabı (.xlsx)","Formelarbeitsmappe (.xlsx)")}</h4><p>{t("Editable numeric inputs; population, waste, airspace and generated gas recalculate in Excel. Fixed years. No fleet, compost facility, recovery, energy or climate formulas.","Düzenlenebilir sayısal girdiler; nüfus, atık, depolama hacmi ve üretilen gaz Excel'de yeniden hesaplanır. Yıllar sabittir. Filo, kompost tesisi, gaz geri kazanımı, enerji ve iklim formülleri yoktur.","Bearbeitbare Zahlenwerte; Bevölkerung, Abfall, Deponievolumen und erzeugtes Gas werden in Excel neu berechnet. Feste Jahre. Keine Formeln für Fuhrpark, Kompostanlage, Gasnutzung, Energie oder Klima.")}</p><button type="button" data-oe-reference-download="formula" disabled={!available||busy} onClick={()=>{void run("formula")}}>{t("Download formula workbook","Formüllü Excel indir","Formelarbeitsmappe herunterladen")}</button></article>
    <article><h4>{oeText("CSV dataset (.csv)")}</h4><label htmlFor="oe-export-table">{oeText("Dataset")}</label><select id="oe-export-table" disabled={busy} value={table} onChange={e=>setTable(e.target.value)}>{datasets.map(d=><option key={d} value={d}>{oeText(d)}</option>)}</select><button type="button" disabled={!available||busy} onClick={()=>{void run("csv")}}>{oeText("Download CSV")}</button></article>
      <article><h4>{oeText("Results JSON (.json)")}</h4><p>{oeText("Versioned scenario, reference assumptions, metrics, warnings and all tables. Not a scenario import file.")}</p><button type="button" disabled={!available||busy} onClick={()=>{void run("json")}}>{oeText("Download results JSON")}</button></article>
    </div>
    <DeferredToolDisclosure id="oe-report-entry" className="oe-report-disclosure" label={t("Engineering Report Studio","Mühendislik Rapor Stüdyosu","Technisches Berichtsstudio")} load={loadEngineeringReport} panelKey={source} panelProps={{scenario:selected?.scenario??scenario,label,available,language,onDownload:download}}/>
    <p className="oe-export-note">{oeText("CSV: UTF-8 with BOM, comma-delimited, decimal point. Text that could be interpreted as a formula is escaped. Use the scenario library's JSON export to restore editable city inputs.")}</p>
    {busy&&<p role="status">{t("Preparing requested export…","İstenen çıktı hazırlanıyor…","Angeforderter Export wird vorbereitet…")}</p>}
    {status&&<p role="status">{status}</p>}{error&&<p role="alert" className="oe-export-error">{oeText("Export failed: ")}{error}</p>}
  </section>
}
