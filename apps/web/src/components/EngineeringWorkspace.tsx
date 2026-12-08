import {useEffect,useRef,useState} from 'react'
import {createEngineeringProject,parseEngineeringProject,replayEngineeringProject,type EngineeringProject,type EngineeringReplay} from '../../../../packages/core/src/engineeringProject'
import {encodeEngineeringArchive} from '../../../../packages/core/src/engineeringArchive'
import {createOperationsProject,parseOperationsProject,replayOperationsProject,type OperationsProject,type OperationsReplay} from '../../../../packages/core/src/operationsProject'
import {encodeOperationsArchive,inspectConnectedArchive} from '../../../../packages/core/src/operationsArchive'
import {PROJECT_ARCHIVE_MAX_BYTES,PROJECT_ARCHIVE_MIME} from '../../../../packages/core/src/projectArchive'
import {forkProjectDocument,replayProjectDocument,type ProjectDocument} from '../../../../packages/core/src/projectDocument'
import {PROJECT_PARAMETER_KEYS,PROJECT_PARAMETERS} from '../../../../packages/core/src/projectContracts'
import {guidedCopy} from '../guidedProjectCopy'
import {engineeringCopy,engineeringLabel} from '../engineeringWorkspaceCopy'
import {operationsCopy} from '../operationsWorkspaceCopy'
import {engineeringColumnLabels,engineeringInputRows} from '../engineeringReview'
import type {EngineeringCommit,EngineeringTokens} from '../engineeringBridge'
import type {OperationsTokens} from '../operationsBridge'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
import type {EngineeringWorkspaceActions} from './EngineeringWorkspaceEntry'
import {OperationsInputReview,OperationsResultReview} from './OperationsReview'
import './guidedProject.css'
import './projectWorkspace.css'
import './engineeringWorkspace.css'

type Review={document:EngineeringProject;replay:EngineeringReplay;revision:number;tokens:EngineeringTokens;imported:boolean;operations?:{document:OperationsProject;replay:OperationsReplay;tokens:OperationsTokens}}
type Revert={project:ProjectDocument;revision:number;transaction:Pick<EngineeringCommit,'revert'>;operations?:boolean}
function operationsReview(document:OperationsProject,replay:OperationsReplay,revision:number,tokens:OperationsTokens,imported:boolean):Review{return {document:document.engineering,replay:{status:replay.status,issues:[],result:replay.result?.engineering??null},revision,tokens:tokens.engineering,imported,operations:{document,replay,tokens}}}
const format=(v:number)=>v.toLocaleString(oeLocale(),{maximumSignificantDigits:12})
export default function EngineeringWorkspace({onApply,openRequest,onClose}:EngineeringWorkspaceActions&{openRequest:number;onClose:()=>void}){
 const language=useOpenEnviroLanguage(),t=engineeringCopy(language),o=operationsCopy(language),g=guidedCopy(language),active=useCityWorkspace(),connected=active.state.mode==='connected'
 const [review,setReview]=useState<Review|null>(null),[revert,setRevert]=useState<Revert|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[table,setTable]=useState<'waste'|'landfill'|'phases'|'stress'|'gas'>('landfill')
 const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null),sequence=useRef(0)
 useEffect(()=>{if(openRequest&&dialog.current&&!dialog.current.open&&!document.querySelector('dialog[open]')){dialog.current.showModal();heading.current?.focus({preventScroll:true})}},[openRequest])
 const label=(value:string)=>engineeringLabel(language,value)
 const clear=()=>{setError('');setNotice('')}
 const capturedEngineering=(project:ProjectDocument,models:ReturnType<typeof active.engineering.capture>)=>createEngineeringProject(project,models.landfill,models.gas,{landfill:{status:models.statuses.landfill,note:'Captured from the connected Landfill Builder; local source declaration, independently unverified.'},gas:{status:models.statuses.gas,note:'Captured from the connected Gas Simulator; representative chemistry and operating assumptions, independently unverified.'}})
 const capture=()=>{clear();try{if(!connected)throw new RangeError('Connected City required');const current=active.capture(),models=active.engineering.capture(),document=capturedEngineering(current.document,models);setReview({document,replay:replayEngineeringProject(document),revision:current.revision,tokens:models.tokens,imported:false})}catch{setReview(null);setError(t.error)}}
 const captureOperations=()=>{clear();try{if(!connected)throw new RangeError('Connected City required');const current=active.capture(),models=active.operations.capture(),engineering=capturedEngineering(current.document,models.engineering),document=createOperationsProject(engineering,models.fleet,models.economics,models.compost,{fleet:{status:models.statuses.fleet,note:'Captured from the connected fleet network; effective coefficient basis and zone settings are independently unverified.'},economics:{status:models.statuses.economics,note:'Captured fleet cost and fuel assumptions; arbitrary currency units and direct combustion CO2, independently unverified.'},compost:{status:models.statuses.compost,note:'Captured representative feed, active recipe and process assumptions; chemistry is not inferred from city diversion and is independently unverified.'}});setReview(operationsReview(document,replayOperationsProject(document),current.revision,models.tokens,false))}catch{setReview(null);setError(t.error)}}
 const inspect=async(file:File|undefined)=>{const id=++sequence.current;setReview(null);clear();if(!file)return;setBusy(true);try{const current=active.capture(),tokens=active.engineering.tokens();let operatingTokens:OperationsTokens|undefined;try{operatingTokens=active.operations.tokens()}catch{/* Engineering-only archives do not require operating adapters. */}if(file.size>PROJECT_ARCHIVE_MAX_BYTES)throw new RangeError('Oversized archive');const r=await inspectConnectedArchive(new Uint8Array(await file.arrayBuffer()));if(id===sequence.current){if(r.kind==='operations'){if(!operatingTokens)throw new RangeError('Operating laboratories are not ready');setReview(operationsReview(r.document,r.replay,current.revision,operatingTokens,true))}else setReview({document:r.document,replay:r.replay,revision:current.revision,tokens,imported:true})}}catch{if(id===sequence.current)setError(t.error)}finally{if(id===sequence.current)setBusy(false)}}
 const download=async()=>{if(!review||busy)return;clear();setBusy(true);try{const bytes=review.operations?await encodeOperationsArchive(review.operations.document):await encodeEngineeringArchive(review.document),url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:PROJECT_ARCHIVE_MIME})),a=document.createElement('a');a.href=url;a.download=review.operations?'openenviro-operations.openenviro':'openenviro-engineering.openenviro';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{setError(t.error)}finally{setBusy(false)}}
 const apply=()=>{if(!review||review.replay.status!=='READY')return;clear();try{
   if(!connected||review.revision!==active.capture().revision)throw new RangeError('Changed project')
   const previous=active.capture().document,document=parseEngineeringProject({...review.document,project:forkProjectDocument(review.document.project,'project-'+crypto.randomUUID()),provenance:{landfill:{status:'EDITED_ASSUMPTIONS',note:'Applied engineering settings; imported source declarations were not independently verified.'},gas:{status:'EDITED_ASSUMPTIONS',note:'Applied engineering settings; imported source declarations were not independently verified.'}}})
   const city=replayProjectDocument(document.project)
   if(review.operations){
    const next=parseOperationsProject({...review.operations.document,engineering:document,provenance:{fleet:{status:'EDITED_ASSUMPTIONS',note:'Applied network settings; source declarations were not independently verified.'},economics:{status:'EDITED_ASSUMPTIONS',note:'Applied cost and fuel assumptions; source declarations were not independently verified.'},compost:{status:'EDITED_ASSUMPTIONS',note:'Applied representative compost recipe and process assumptions; source declarations were not independently verified.'}}}),r=replayOperationsProject(next),transaction=active.operations.prepare(next,review.operations.tokens)
    if(r.status!=='READY'||city.status!=='READY')throw new RangeError('Invalid project')
    if(!onApply(city.scenario!,document.project,review.revision,transaction.commit))return
    const current=active.capture();setRevert({project:previous,revision:current.revision,transaction,operations:true});setReview(operationsReview({...next,engineering:{...document,project:current.document}},r,current.revision,transaction.nextTokens,false));setNotice(o.applied);return
   }
   const r=replayEngineeringProject(document),transaction=active.engineering.prepare(document,review.tokens)
   if(r.status!=='READY'||city.status!=='READY')throw new RangeError('Invalid project')
   if(!onApply(city.scenario!,document.project,review.revision,transaction.commit))return
   const current=active.capture();setRevert({project:previous,revision:current.revision,transaction});setReview({document:{...document,project:current.document},replay:r,revision:current.revision,tokens:transaction.nextTokens,imported:false});setNotice(t.applied)
  }catch{setError(t.conflict)}}
 const undo=()=>{if(!revert)return;clear();try{if(!connected||revert.revision!==active.capture().revision)throw new RangeError('Changed project');const city=replayProjectDocument(revert.project);if(city.status!=='READY')throw new RangeError('Invalid previous project');if(!onApply(city.scenario!,revert.project,revert.revision,revert.transaction.revert))return;setRevert(null);setReview(null);setNotice(revert.operations?o.reverted:t.reverted)}catch{setError(t.conflict)}}
 const result=review?.replay.result,shown=result?.tables[table],doc=review?.document
 const summary=result?[['landfillMass',label('Lifetime landfill mass (t)'),result.summary.city.lifetimeLandfill,'t'],['occupiedVolume',label('Occupied volume'),result.summary.landfill.occupiedVolume,'m³'],['targetAirspace',label('Target airspace'),result.summary.landfill.targetAirspace,'m³'],['methane',label('Modeled cumulative CH₄'),result.summary.gas.cumulativeMethaneVolume,'m³'],['electricity',label('Cumulative net electricity'),result.summary.gas.energyTotals.netElectricityMWh,'MWh'],['climate',label('Cumulative net climate benefit'),result.summary.gas.climateTotals.netClimateBenefitTCO2e,'tCO₂e']] as const:[]
 return <dialog ref={dialog} className="oe-guide-dialog oe-project-dialog oe-engineering-dialog" aria-labelledby="oe-engineering-title" onClose={onClose} data-oe-engineering-workspace="READY" data-oe-engineering-revision={active.revision}>
  <div className="oe-guide-header"><h3 ref={heading} tabIndex={-1} id="oe-engineering-title">{t.title}</h3><button type="button" data-oe-engineering-close onClick={()=>dialog.current?.close()}>{t.close}</button></div>
  <p>{review?.operations?o.scope:t.scope}</p><p>{o.choose}</p>{!connected&&<p role="status">{t.connected}</p>}
  <div className="oe-guide-actions"><button type="button" data-oe-engineering-capture disabled={!connected||busy} onClick={capture}>{t.capture}</button><button type="button" data-oe-operations-capture disabled={!connected||busy} onClick={captureOperations}>{o.capture}</button><button type="button" data-oe-engineering-revert disabled={!connected||!revert||busy||revert.revision!==active.revision} onClick={undo}>{revert?.operations?o.revert:t.revert}</button></div><p>{review?.operations||revert?.operations?o.revertScope:t.revertScope}</p>
  <label htmlFor="oe-engineering-import-file">{o.import}</label><input id="oe-engineering-import-file" data-oe-engineering-import-file type="file" accept=".openenviro" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void inspect(file)}}/>
  {!review||!doc?<p>{t.empty}</p>:<section className="oe-guide-body" data-oe-engineering-review={review.replay.status} data-oe-operations-review={review.operations?.replay.status} data-project-id={doc.project.id} data-imported={String(review.imported)}>
   <h4>{t.preview}</h4><p>{doc.project.title} · {doc.project.location.city} · {doc.project.location.country}</p>
   {review.imported&&<p data-oe-engineering-integrity="CHECKED">{t.integrity}</p>}
   <p role="status">{review.replay.status==='READY'?t.ready:t.invalid}</p>
   {review.revision!==active.revision&&<p>{t.conflict}</p>}
   <div className="oe-guide-actions"><button type="button" data-oe-engineering-apply disabled={!connected||busy||review.replay.status!=='READY'||review.revision!==active.revision} onClick={apply}>{t.apply}</button><button type="button" data-oe-engineering-export disabled={busy} onClick={()=>void download()}>{review.operations?o.export:t.export}</button></div>
   <details data-oe-engineering-details><summary>{t.sources}</summary><p>{t.claims}</p><h4>{t.project}</h4>
    <dl className="oe-project-import-values">{PROJECT_PARAMETER_KEYS.map(key=>{const p=doc.project.parameters[key];return <div key={key} data-oe-engineering-project-field={key} data-value={p.value===null?'null':p.value} data-source={p.source}><dt>{g.fields[key][0]} ({PROJECT_PARAMETERS[key].unit})</dt><dd>{p.value===null?'—':String(p.value)} · {p.source} · {p.sourceId??'—'}</dd></div>})}</dl>
    {doc.project.sources.map(s=><article className="oe-project-source" key={s.id}><h5>{s.title}</h5><p>{s.kind} · {s.publisher||'—'} · {s.period||'—'} · {s.geography||'—'}</p><p>{s.licence||'—'}</p><p>{s.note}</p>{s.url&&<a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>}</article>)}
    <p>{t.inactive}</p>{(['landfill','gas'] as const).map(section=><section key={section}><h4>{t[section]}</h4><p data-oe-engineering-source={section} data-status={doc.provenance[section].status}>{t.status}: {t[doc.provenance[section].status]}</p><p>{doc.provenance[section].note}</p><dl className="oe-project-import-values">{engineeringInputRows(doc,section).map(row=><div key={row.path} data-oe-engineering-setting={row.path} data-value={row.value} data-unit={row.unit}><dt>{row.material!==undefined?row.material+' · ':null}{label(row.label)}</dt><dd>{typeof row.display==='number'?format(row.display):row.unit==='mode'&&Object.hasOwn(t,row.display)?t[row.display as keyof typeof t]:row.display}</dd></div>)}</dl></section>)}
    {review.operations&&<OperationsInputReview document={review.operations.document}/>}
   </details>
   {review.operations?.replay.result&&<OperationsResultReview result={review.operations.replay.result}/>}
   {result&&<><h4>{t.results}</h4><dl className="oe-guide-results">{summary.map(([key,label,value,unit])=><div key={key}><dt>{label}</dt><dd data-oe-engineering-result={key} data-value={value}>{format(value)} {unit}</dd></div>)}</dl>
    <label htmlFor="oe-engineering-table-select">{t.table}</label><select id="oe-engineering-table-select" value={table} onChange={e=>setTable(e.target.value as typeof table)}>{(['waste','landfill','phases','stress','gas'] as const).map(key=><option key={key} value={key}>{t[key]}</option>)}</select>
    {shown&&<div className="oe-engineering-table" tabIndex={0} role="region" aria-label={t[table]}><table data-oe-engineering-table={table} data-row-count={shown.rows.length}><caption>{t[table]} · {t.row}: {shown.rows.length}</caption><thead><tr>{shown.columns.map((key,i)=><th scope="col" key={key}>{label(engineeringColumnLabels[key]??key)}<br/>{shown.units[i]}</th>)}</tr></thead><tbody>{shown.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=>j===0?<th scope="row" key={j} data-value={String(cell)}>{String(cell??'—')}</th>:<td key={j} data-value={String(cell)}>{typeof cell==='number'?format(cell):cell===null?t.unknown:cell?t.yes:t.no}</td>)}</tr>)}</tbody></table></div>}
    <h4>{t.warnings}</h4><ul>{result.warnings.map(code=><li key={code}>{Object.hasOwn(t,code)?t[code as keyof typeof t]:code}</li>)}</ul>
   </>}
  </section>}
  {error&&<p role="alert" data-oe-engineering-error>{error}</p>}{notice&&<p role="status" data-oe-engineering-notice>{notice}</p>}<p>{t.local}</p>
 </dialog>
}
