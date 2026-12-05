import { useState } from "react"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import { createEngineeringExport, encodeCsv, encodeEngineeringJson, exportFilename } from "../../../../packages/core/src/dataExport"
import { encodeXlsx } from "../../../../packages/core/src/xlsxExport"
import "./dataExport.css"

type Props={scenario:CityScenario;dirty:boolean;records:readonly {id:string;label:string;scenario:CityScenario}[]}
function download(content:string|Uint8Array,mime:string,filename:string){
  const blob=new Blob([typeof content==="string"?content:new Uint8Array(content).buffer],{type:mime})
  const url=URL.createObjectURL(blob),a=document.createElement("a")
  try{a.href=url;a.download=filename;document.body.appendChild(a);a.click()}finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
const datasets=["Summary","Inputs","Annual waste","Airspace","Gas energy climate","Notes and warnings"]
export default function DataExportPanel({scenario,dirty,records}:Props){
  const [source,setSource]=useState("active"),[table,setTable]=useState("Annual waste"),[status,setStatus]=useState(""),[error,setError]=useState("")
  const selected=source==="active"?undefined:records.find(r=>`saved:${r.id}`===source)
  const available=source==="active"||!!selected
  const label=selected?.label??scenario.name
  function run(format:"xlsx"|"csv"|"json"){
    setStatus("");setError("")
    try{
      if(!available)throw Error("Selected record is no longer available. Choose a scenario.")
      const result=createEngineeringExport(selected?.scenario??scenario,label)
      if(format==="xlsx")download(encodeXlsx(result.tables),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",exportFilename(label,"results.xlsx"))
      else if(format==="json")download(encodeEngineeringJson(result),"application/json;charset=utf-8",exportFilename(label,"results.json"))
      else {const dataset=result.tables.find(t=>t.name===table);if(!dataset)throw Error("Unknown dataset");download(encodeCsv(dataset),"text/csv;charset=utf-8",exportFilename(label,table.toLowerCase().replaceAll(" ","-")+".csv"))}
      setStatus(`Download requested for ${label}. ${result.gasAvailable?"":"Gas data unavailable: review Summary and Notes and warnings."}`)
    }catch(e){setError(e instanceof Error?e.message:String(e))}
  }
  return <section id="data-export" className="oe-export" aria-labelledby="oe-export-title">
    <p className="eyebrow">DATA INTEROPERABILITY / V1</p><h3 id="oe-export-title">Export Engineering Results</h3>
    <p>Recalculate applied or saved city inputs on the same fixed reference engineering basis as Scenario Comparison. This is not an export of live individual lab settings.</p>
    <label htmlFor="oe-export-source">Scenario source</label><select id="oe-export-source" value={available?source:""} onChange={e=>{setSource(e.target.value);setError("");setStatus("")}}>
      {!available&&<option value="" disabled>Choose a scenario</option>}<option value="active">Applied city scenario</option>{records.map(r=><option key={r.id} value={`saved:${r.id}`}>{r.label}</option>)}
    </select>
    {dirty&&source==="active"&&<p role="status" className="oe-export-note">Unapplied edits are excluded. Results use the last applied scenario.</p>}
    <div className="oe-export-grid">
      <article><h4>Excel workbook (.xlsx)</h4><p>Six worksheets, numeric cells, frozen headers and filters.</p><button type="button" disabled={!available} onClick={()=>run("xlsx")}>Download Excel</button></article>
      <article><h4>CSV dataset (.csv)</h4><label htmlFor="oe-export-table">Dataset</label><select id="oe-export-table" value={table} onChange={e=>setTable(e.target.value)}>{datasets.map(d=><option key={d} value={d}>{d}</option>)}</select><button type="button" disabled={!available} onClick={()=>run("csv")}>Download CSV</button></article>
      <article><h4>Results JSON (.json)</h4><p>Versioned scenario, reference assumptions, metrics, warnings and all tables. Not a scenario import file.</p><button type="button" disabled={!available} onClick={()=>run("json")}>Download results JSON</button></article>
    </div>
    <p className="oe-export-note">CSV: UTF-8 with BOM, comma-delimited, decimal point. Text that could be interpreted as a formula is escaped. Use the scenario library's JSON export to restore editable city inputs.</p>
    {status&&<p role="status">{status}</p>}{error&&<p role="alert" className="oe-export-error">Export failed: {error}</p>}
  </section>
}
