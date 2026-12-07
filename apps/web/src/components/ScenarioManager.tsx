/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useEffect, useState, type ChangeEvent } from "react"
import { browseScenarios, scenarioSort, studioText, validRename, visibleSelection, type ScenarioSort } from "../scenarioStudio"
import "../scenarioStudio.css"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import { SCENARIO_LIBRARY_KEY, MAX_SAVED_SCENARIOS, MAX_SCENARIO_JSON_LENGTH, readScenarioLibrary, writeScenarioLibrary, saveCityScenario, loadSavedCityScenario, duplicateSavedCityScenario, replaceSavedCityScenario, removeSavedCityScenario, exportCityScenario, encodeScenarioLibrary, importCityScenarios, type LibrarySnapshot, type ScenarioLibrary } from "../../../../packages/core/src/scenarioLibrary"
import "./scenarioManager.css"
import ScenarioComparison from "./ScenarioComparison"
import DataExportPanel from "./DataExportPanel"
import ScenarioSharePanel from "./ScenarioSharePanel"

type Props = { scenario: CityScenario; dirty: boolean; onLoad: (scenario: CityScenario) => boolean }
type LibraryView = { snapshot: LibrarySnapshot | null; error: string }
const message = (e: unknown) => e instanceof Error ? e.message : String(e)
function readLocal(): LibraryView {
  try { return {snapshot:readScenarioLibrary(window.localStorage),error:""} }
  catch(e) { return {snapshot:null,error:message(e)} }
}
function newId(){return `saved-${globalThis.crypto.randomUUID()}`}
function downloadJson(text:string,filename:string){
  const url=URL.createObjectURL(new Blob([text],{type:"application/json;charset=utf-8"}))
  const a=document.createElement("a");a.href=url;a.download=filename
  document.body.appendChild(a);a.click();a.remove()
  // Allow the browser to consume the object URL before revoking it.
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const fileName=(label:string)=>label.replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70)||"city-scenario"
const dateLabel=(s:string)=>new Date(s).toLocaleString(oeLocale())
export default function ScenarioManager({scenario,dirty,onLoad}:Props){
  const language=useOpenEnviroLanguage(), t=studioText(language)

  const [view,setView]=useState<LibraryView>(readLocal)
  const [selection,setSelection]=useState("")
  const [label,setLabel]=useState("")
  const [notice,setNotice]=useState("")
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [query,setQuery]=useState("")
  const [sort,setSort]=useState<ScenarioSort>("recent")
  const [renameDraft,setRenameDraft]=useState<{id:string;value:string}|null>(null)
  const [stale,setStale]=useState(false)
  useEffect(()=>{
    const changed=(event:StorageEvent)=>{if(event.key===SCENARIO_LIBRARY_KEY||event.key===null)setStale(true)}
    window.addEventListener("storage",changed)
    return ()=>window.removeEventListener("storage",changed)
  },[])
  const snapshot=view.snapshot, records=snapshot?.library.records??[]
  const visibleRecords=browseScenarios(records,query,sort,oeLocale())
  const selected=visibleSelection(visibleRecords,selection)
  const renameValue=selected?(renameDraft?.id===selected.id?renameDraft.value:selected.label):""
  const locked=busy||stale
  const full=records.length>=MAX_SAVED_SCENARIOS
  const effectiveLabel=label.trim()||scenario.name
  const fail=(e:unknown)=>{setError(message(e));setNotice("")}
  const refresh=()=>{setView(readLocal());setError("");setNotice("");setStale(false);setRenameDraft(null)}
  const mutate=(make:(library:ScenarioLibrary)=>ScenarioLibrary, success:string, nextSelection?:string)=>{
    if(!snapshot||locked)return false
    try{
      const next=writeScenarioLibrary(window.localStorage,snapshot,make(snapshot.library))
      setView({snapshot:next,error:""});if(nextSelection){setSelection(nextSelection);setQuery("");setRenameDraft(null)}
      setNotice(success);setError("");return true
    }catch(e){fail(e);return false}
  }
  const rename=()=>{
    if(!selected||locked||!validRename(renameValue,selected.label))return
    if(mutate(l=>replaceSavedCityScenario(l,selected.id,selected.scenario,renameValue.trim(),new Date().toISOString()),t.renamed)){
      setQuery("");setRenameDraft(null)
    }
  }
  const save=()=>{try{const id=newId();mutate(l=>saveCityScenario(l,scenario,id,effectiveLabel,new Date().toISOString()),"Committed city scenario saved.",id)}catch(e){fail(e)}}
  const saveShared=(incoming:CityScenario)=>{if(!snapshot||locked||full)return false;try{const id=newId();return mutate(l=>saveCityScenario(l,incoming,id,incoming.name,new Date().toISOString()),"Shared city scenario saved as a new copy.",id)}catch(e){fail(e);return false}}
  const duplicate=()=>{if(!selected)return;try{const id=newId();mutate(l=>duplicateSavedCityScenario(l,selected.id,id,`${selected.label.slice(0,110)} (copy)`,new Date().toISOString()),"Saved scenario duplicated.",id)}catch(e){fail(e)}}
  const replace=()=>{if(!selected||!window.confirm(`Replace saved record "${selected.label}" with the currently applied city scenario?`))return;mutate(l=>replaceSavedCityScenario(l,selected.id,scenario,label.trim()||selected.label,new Date().toISOString()),"Saved record replaced.")}
  const remove=()=>{if(!selected||!window.confirm(`Delete saved record "${selected.label}"? The active city scenario will not change.`))return;mutate(l=>removeSavedCityScenario(l,selected.id),"Saved record deleted.")}
  const load=()=>{if(!selected||!snapshot||locked)return;try{if(onLoad(loadSavedCityScenario(snapshot.library,selected.id))){setNotice(`Loaded ${selected.label}.`);setError("")}}catch(e){fail(e)}}
  const exportCurrent=()=>{try{downloadJson(exportCityScenario(scenario),`${fileName(scenario.name)}.json`)}catch(e){fail(e)}}
  const exportSelected=()=>{if(!selected)return;try{downloadJson(exportCityScenario(selected.scenario),`${fileName(selected.label)}.json`)}catch(e){fail(e)}}
  const backup=()=>{if(!snapshot)return;try{downloadJson(encodeScenarioLibrary(snapshot.library),"openenviro-scenario-library.json")}catch(e){fail(e)}}
  const exportRaw=()=>{try{const raw=window.localStorage.getItem(SCENARIO_LIBRARY_KEY);if(raw===null)throw Error("No stored library found.");downloadJson(raw,"openenviro-library-recovery.json")}catch(e){fail(e)}}
  const importFile=async(file:File)=>{
    if(!snapshot||locked)return
    setBusy(true);setError("");setNotice("")
    try{
      if(file.size>MAX_SCENARIO_JSON_LENGTH)throw Error("JSON file exceeds the 2 MB import limit.")
      const text=await file.text(), next=importCityScenarios(snapshot.library,text,newId,new Date().toISOString())
      const count=next.records.length-snapshot.library.records.length
      if(count===0){setNotice("The imported backup contains no saved scenarios.");return}
      const stored=writeScenarioLibrary(window.localStorage,snapshot,next)
      setView({snapshot:stored,error:""});setSelection(stored.library.records[stored.library.records.length-1].id);setQuery("");setRenameDraft(null)
      setNotice(`Imported ${count} scenario(s) as new saved copies. Load a record to apply it.`)
    }catch(e){fail(e)}finally{setBusy(false)}
  }
  const chooseFile=(e:ChangeEvent<HTMLInputElement>)=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void importFile(file)}
  return <section id="scenario-manager" className="oe-scenario-manager" aria-labelledby="oe-scenario-manager-title">
    <div className="oe-library-heading"><div><p className="eyebrow">{oeText("LOCAL SCENARIO LIBRARY / V1")}</p><h3 id="oe-scenario-manager-title">{oeText("My Scenarios")}</h3></div><small>{snapshot?`${records.length} / ${MAX_SAVED_SCENARIOS} saved`:oeText("Storage unavailable")}</small></div>
    <p>{oeText("Save and restore applied city inputs. Engineering-specific lab parameters, computed outputs and independent drafts are not included. Saving never applies unapplied edits.")}</p>
    <div className="oe-library-active"><small>{oeText("Current applied scenario")}</small><strong>{scenario.name}</strong><span>{scenario.city.name} · {scenario.designYear} · {scenario.projection.startYear}–{scenario.projection.endYear}</span>{dirty&&<p className="oe-library-warning">{oeText("Unapplied edits are not saved or exported. Apply them first if you want to keep them.")}</p>}</div>
    <ScenarioSharePanel scenario={scenario} selected={locked?null:selected?.scenario??null} dirty={dirty} locked={!snapshot||locked||full} onSave={saveShared}/>
    <div className="oe-library-actions"><button type="button" onClick={exportCurrent}>{oeText("Export applied JSON")}</button><button type="button" data-oe-library-action="refresh" disabled={busy} onClick={refresh}>{oeText("Refresh library")}</button></div>
    {view.error&&<div role="alert" className="oe-library-warning"><p>{oeText("Library unavailable: ")}{view.error}{oeText(". Existing storage will not be overwritten.")}</p><button type="button" onClick={exportRaw}>{oeText("Export raw recovery data")}</button></div>}
    {stale&&<p className="oe-library-warning" role="status" data-oe-library-stale>{t.stale}</p>}
    {snapshot&&<>
      <label htmlFor="oe-library-label">{oeText("Save label (optional)")}</label><input id="oe-library-label" maxLength={120} value={label} placeholder={scenario.name} onChange={e=>setLabel(e.target.value)}/>
      <div className="oe-library-actions"><button type="button" data-oe-library-action="save" disabled={locked||full||dirty} onClick={save}>{oeText("Save as new scenario")}</button><button type="button" data-oe-library-action="backup" disabled={locked} onClick={backup}>{oeText("Export library backup")}</button><label className="oe-library-import" htmlFor="oe-library-import">{oeText("Import JSON")}</label><input id="oe-library-import" type="file" accept=".json,application/json" disabled={locked||full} onChange={chooseFile}/></div>
      {full&&<p className="oe-library-warning">{oeText("Library is full. Export a backup and remove an entry before adding another.")}</p>}
      {records.length===0?<p className="oe-library-empty">{oeText("No saved scenarios yet. Apply a city scenario and save your first copy.")}</p>:<>
        <div className="oe-studio-toolbar">
          <div><label htmlFor="oe-library-query">{t.search}</label><input type="search" id="oe-library-query" placeholder={t.hint} value={query} onChange={e=>setQuery(e.target.value)} maxLength={240}/></div>
          <div><label htmlFor="oe-library-sort">{t.sort}</label><select id="oe-library-sort" value={sort} onChange={e=>setSort(scenarioSort(e.target.value))}><option value="recent">{t.recent}</option><option value="oldest">{t.oldest}</option><option value="name">{t.name}</option><option value="year">{t.year}</option></select></div>
          <button type="button" className="oe-studio-secondary" data-oe-library-action="clear" disabled={!query} onClick={()=>setQuery("")}>{t.clear}</button>
        </div>
        <p role="status" className="oe-studio-count" data-oe-library-count>{visibleRecords.length} / {records.length} · {t.matches}</p>
        {!visibleRecords.length&&<p className="oe-library-empty">{t.none}</p>}
        <div className="oe-library-list" role="group" aria-label={oeText("Saved city scenarios")}>{visibleRecords.map(r=><button type="button" key={r.id} data-oe-library-record={r.id} aria-pressed={r.id===selected?.id} className="oe-library-card" onClick={()=>{setSelection(r.id);setRenameDraft(null)}}><strong>{r.label}</strong><span>{r.scenario.city.name} · {r.scenario.designYear}</span><small>{oeText("Recycling ")}{Number((r.scenario.projection.recyclingFraction*100).toFixed(2))}{oeText("% · Updated ")}{dateLabel(r.updatedAt)}</small></button>)}</div>
        {!selected&&visibleRecords.length>0&&<p className="oe-library-muted">{t.pick}</p>}
        {selected&&<div className="oe-library-detail" data-oe-library-selected={selected.id}><strong>{oeText("Selected: ")}{selected.label}</strong><p>{selected.scenario.name} · {selected.scenario.projection.startYear}–{selected.scenario.projection.endYear}</p><div className="oe-studio-rename"><div><label htmlFor="oe-library-rename">{t.rename}</label><input id="oe-library-rename" value={renameValue} maxLength={120} onChange={e=>setRenameDraft({id:selected.id,value:e.target.value})} aria-describedby="oe-library-rename-hint"/></div><button type="button" data-oe-library-action="rename" disabled={locked||!validRename(renameValue,selected.label)} onClick={rename}>{t.applyRename}</button><small id="oe-library-rename-hint">{t.renameHint}</small></div><div className="oe-library-actions"><button type="button" data-oe-library-action="load" disabled={locked} onClick={load}>{oeText("Load selected")}</button><button type="button" data-oe-library-action="duplicate" disabled={locked||full} onClick={duplicate}>{oeText("Duplicate selected")}</button><button type="button" data-oe-library-action="replace" disabled={locked||dirty} onClick={replace}>{oeText("Replace with applied scenario")}</button><button type="button" className="oe-studio-secondary" onClick={exportSelected}>{oeText("Export selected JSON")}</button><button type="button" className="oe-library-delete" data-oe-library-action="delete" disabled={locked} onClick={remove}>{oeText("Delete selected")}</button></div></div>}
      </>}
    </>}
    {snapshot&&<ScenarioComparison records={records}/>}
    <DataExportPanel scenario={scenario} dirty={dirty} records={records}/>
    {error&&<p role="alert" className="oe-library-warning">{oeText("Operation failed: ")}{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">{oeText("Reading and validating JSON…")}</p>}
    <p className="oe-library-muted">{oeText("Records remain in this browser profile and website origin. Reloading starts the default city workspace; load a saved record to restore it. JSON backups are recommended before clearing site data. Import creates new records and never overwrites an existing one.")}</p>
  </section>
}
