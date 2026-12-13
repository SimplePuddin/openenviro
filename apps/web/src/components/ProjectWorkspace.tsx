import {useEffect,useRef,useState} from 'react'
import {PROJECT_PARAMETER_KEYS,PROJECT_PARAMETERS,type ProjectParameter} from '../../../../packages/core/src/projectContracts'
import {parseProjectDocument,editProjectDocument,forkProjectDocument,type ProjectDocument,type ProjectReplay} from '../../../../packages/core/src/projectDocument'
import {replayKernelProject} from '../../../../packages/core/src/projectDependency'
import {encodeProjectArchive,inspectProjectArchive,PROJECT_ARCHIVE_MAX_BYTES,PROJECT_ARCHIVE_MIME} from '../../../../packages/core/src/projectArchive'
import {displayDecimalDraft} from '../../../../packages/core/src/localizedNumber'
import {parseProjectNumeric,projectNumericDraft,projectNumericDomain} from '../../../../packages/core/src/projectNumeric'
import {readCheckpoint,writeCheckpoint,PROJECT_CHECKPOINT_KEY,type Checkpoint} from '../localProjectCheckpoint'
import {guidedDisplayUnit} from '../guidedProject'
import {guidedCopy,guidedUnitLabel} from '../guidedProjectCopy'
import {projectWorkspaceCopy} from '../projectWorkspaceCopy'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
import LocalizedNumberInput,{LocalizedNumberHint} from './LocalizedNumberInput'
import type {ProjectWorkspaceActions} from './ProjectWorkspaceEntry'
import './guidedProject.css'
import './projectWorkspace.css'

type Draft={base:ProjectDocument;identity:{title:string;city:string;country:string};raw:Record<ProjectParameter,string>;touched:Partial<Record<ProjectParameter,true>>;revision:number}
type Preview={draft:Draft;document:ProjectDocument|null;replay:ProjectReplay|null;invalid:boolean;dirty:boolean;errors:Partial<Record<ProjectParameter,'MISSING'|'INVALID'>>}
type Imported=Awaited<ReturnType<typeof inspectProjectArchive>>&{liveStatus:ProjectReplay['status'];expectedRevision:number}
function draftOf(value:ProjectDocument,revision:number):Draft{const d=parseProjectDocument(value);return {base:d,identity:{title:d.title,city:d.location.city,country:d.location.country},raw:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,projectNumericDraft(k,d.parameters[k].value)])) as Draft['raw'],touched:{},revision}}
function preview(draft:Draft,previous?:ProjectReplay|null):Preview{
 const dirty=Object.keys(draft.touched).length>0||draft.identity.title!==draft.base.title||draft.identity.city!==draft.base.location.city||draft.identity.country!==draft.base.location.country
 const errors:Preview['errors']={}
 try{
  const changes:Partial<Record<ProjectParameter,number|null>>={}
  for(const key of PROJECT_PARAMETER_KEYS){if(!draft.touched[key]){if(draft.base.parameters[key].value===null)errors[key]='MISSING';continue}const parsed=parseProjectNumeric(key,draft.raw[key],'existing-project');if(parsed.code)errors[key]=parsed.code;changes[key]=parsed.value}
  if(Object.values(errors).includes('INVALID'))throw new RangeError('Invalid field')
  const document=dirty?editProjectDocument(draft.base,changes,draft.identity):parseProjectDocument(draft.base)
  return {draft,document,replay:replayKernelProject(document,previous??undefined),invalid:false,dirty,errors}
 }catch{return {draft,document:null,replay:null,invalid:true,dirty,errors}}
}
const format=(n:number)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:3})
const range=(key:ProjectParameter,language:unknown)=>{const s=projectNumericDomain(key,'existing-project');return '≥ '+displayDecimalDraft(projectNumericDraft(key,s.minimum),language)+' · ≤ '+displayDecimalDraft(projectNumericDraft(key,s.maximum),language)}
export default function ProjectWorkspace({onApply,onNavigate,openRequest,onClose}:ProjectWorkspaceActions&{openRequest:number;onClose:()=>void}){
 const language=useOpenEnviroLanguage(),t=projectWorkspaceCopy(language),g=guidedCopy(language)
 const active=useCityWorkspace(),[current,setCurrent]=useState(()=>preview(draftOf(active.document,active.revision)))
 const [imported,setImported]=useState<Imported|null>(null),[failure,setFailure]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const [checkpoint,setCheckpoint]=useState<Checkpoint<ProjectDocument>|null>(()=>{try{return readCheckpoint(localStorage,PROJECT_CHECKPOINT_KEY,parseProjectDocument)}catch{return null}})
 const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null),importSequence=useRef(0)
 useEffect(()=>{if(openRequest&&dialog.current&&!dialog.current.open&&!document.querySelector('dialog[open]')){dialog.current.showModal();heading.current?.focus({preventScroll:true})}},[openRequest])
 const clear=()=>{setFailure('');setNotice('')}
 const replace=(doc:ProjectDocument)=>{setCurrent(preview(draftOf(doc,active.revision)));setImported(null);clear()}
 const change=(transform:(d:Draft)=>Draft)=>{setCurrent(old=>preview(transform(old.draft),old.replay));clear()}
 const status=current.invalid?'INVALID':current.replay!.status
 const apply=()=>{if(!current.document||current.replay?.status!=='READY')return;try{if(!onApply(current.replay.scenario!,current.document,current.draft.revision))return;const captured=active.capture();setCurrent(preview(draftOf(captured.document,captured.revision)));clear();setNotice(t.applied)}catch{setFailure(current.draft.revision!==active.revision?t.conflict:t.failure)}}
 const history=(direction:'undo'|'redo')=>{try{if(onNavigate(direction,active.revision)){const captured=active.capture();setCurrent(preview(draftOf(captured.document,captured.revision)));setImported(null);clear();setNotice(t.applied)}}catch{setFailure(t.failure)}}
 const save=()=>{if(!current.document)return;try{const old=checkpoint??readCheckpoint(localStorage,PROJECT_CHECKPOINT_KEY,parseProjectDocument);setCheckpoint(writeCheckpoint(localStorage,PROJECT_CHECKPOINT_KEY,old,current.document,parseProjectDocument));clear();setNotice(t.saved)}catch{setFailure(t.failure)}}
 const resume=()=>{try{const saved=readCheckpoint(localStorage,PROJECT_CHECKPOINT_KEY,parseProjectDocument);setCheckpoint(saved);if(!saved.value){setNotice(t.empty);return}replace(saved.value);setNotice(t.resumed)}catch{setFailure(t.failure)}}
 const exportFile=async()=>{if(!current.document||status==='INVALID'||busy)return;setBusy(true);clear();try{const bytes=await encodeProjectArchive(current.document),blob=new Blob([Uint8Array.from(bytes)],{type:PROJECT_ARCHIVE_MIME}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='openenviro-project.openenviro';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{setFailure(t.failure)}finally{setBusy(false)}}
 const importFile=async(file:File|undefined)=>{const request=++importSequence.current,expectedRevision=active.capture().revision;setImported(null);clear();if(!file)return;setBusy(true);try{if(file.size>PROJECT_ARCHIVE_MAX_BYTES)throw new RangeError('Oversized file');const result=await inspectProjectArchive(new Uint8Array(await file.arrayBuffer()));if(request===importSequence.current)setImported({...result,expectedRevision,liveStatus:replayKernelProject(result.document).status})}catch{if(request===importSequence.current)setFailure(t.failure)}finally{if(request===importSequence.current)setBusy(false)}}
 const applyImport=()=>{if(imported?.liveStatus!=='READY'||imported.expectedRevision!==active.capture().revision)return;try{const copy=forkProjectDocument(imported.document,'project-'+crypto.randomUUID()),r=replayKernelProject(copy);if(r.status!=='READY'){setFailure(t.invalid);return}if(!onApply(r.scenario!,copy,imported.expectedRevision))return;setImported(null);const captured=active.capture();setCurrent(preview(draftOf(captured.document,captured.revision)));clear();setNotice(t.applied)}catch{setFailure(t.failure)}}
 const editImport=()=>{if(!imported)return;try{replace(forkProjectDocument(imported.document,'project-'+crypto.randomUUID()))}catch{setFailure(t.failure)}}
 const doc=current.document??current.draft.base
 return <dialog ref={dialog} className="oe-guide-dialog oe-project-dialog" aria-labelledby="oe-project-title" onClose={onClose} data-oe-project-workspace="READY" data-oe-project-revision={active.revision} data-oe-project-dirty={current.dirty?'true':'false'}>
  <div className="oe-guide-header"><div><p>OPENENVIRO / PROJECT V1</p><h3 ref={heading} tabIndex={-1} id="oe-project-title">{t.title}</h3></div><button type="button" data-oe-project-close onClick={()=>dialog.current?.close()}>{t.close}</button></div>
  <p>{t.scope}</p><p>{t.active}: <strong>{active.revision}</strong> · {active.document.title}</p>
  {(current.draft.revision!==active.revision||(imported&&imported.expectedRevision!==active.revision))&&<p role="status">{t.conflict}</p>}
  <div className="oe-guide-actions"><button type="button" data-oe-project-capture disabled={busy} onClick={()=>replace(active.document)}>{t.capture}</button><button type="button" data-oe-project-undo disabled={!active.canUndo||busy} onClick={()=>history('undo')}>{t.undo}</button><button type="button" data-oe-project-redo disabled={!active.canRedo||busy} onClick={()=>history('redo')}>{t.redo}</button></div>
  <section className="oe-guide-body" aria-labelledby="oe-project-preview-title" data-oe-project-preview={status}>
   <h4 id="oe-project-preview-title">{t.preview}</h4>
   <div className="oe-guide-fields">{(['title','city','country'] as const).map(key=><div className="oe-guide-field" key={key}><label htmlFor={'oe-project-identity-'+key}>{g.fields[key==='title'?'name':key][0]}</label><input id={'oe-project-identity-'+key} {...{['data-oe-project-'+key]:''}} maxLength={120} value={current.draft.identity[key]} aria-invalid={!current.draft.identity[key].trim()} aria-describedby={'oe-project-identity-help-'+key} onChange={e=>{const value=e.target.value;change(d=>({...d,identity:{...d.identity,[key]:value}}))}}/><p id={'oe-project-identity-help-'+key}>{!current.draft.identity[key].trim()?g.missing:g.fields[key==='title'?'name':key][1]}</p></div>)}</div>
   <LocalizedNumberHint/>
   <div className="oe-guide-fields">{PROJECT_PARAMETER_KEYS.map(key=><div className="oe-guide-field" key={key}><label htmlFor={'oe-project-'+key}>{g.fields[key][0]} ({guidedUnitLabel(language,guidedDisplayUnit(key))})</label><LocalizedNumberInput id={'oe-project-'+key} data-oe-project-field={key} value={current.draft.raw[key]} onValueChange={value=>change(d=>({...d,raw:{...d.raw,[key]:value},touched:{...d.touched,[key]:true}}))} aria-invalid={!!current.errors[key]} aria-describedby={'oe-project-origin-'+key}/><p id={'oe-project-origin-'+key}>{key==='basePopulation'?t.populationDomain:g.fields[key][1]} {current.errors[key]==='MISSING'?g.missing:current.errors[key]==='INVALID'?g.invalid+': '+range(key,language):''} {t.sourceLabel}: <strong data-oe-project-source={key}>{current.draft.touched[key]?(current.draft.raw[key].trim()?'user':'missing'):doc.parameters[key].source}</strong></p></div>)}</div>
   <p role="status">{status==='READY'?t.ready:status==='MISSING_INPUT'?t.missing:t.invalid}</p>
   {current.replay?.summary&&<dl className="oe-guide-results">{(['population','dailyGenerated','annualGenerated','annualLandfill','lifetimeLandfill','operatingYears'] as const).map((key,i)=><div key={key}><dt>{g.results[i]}</dt><dd data-oe-project-result={key} data-value={current.replay!.summary![key]}>{format(current.replay!.summary![key])}</dd></div>)}</dl>}
   {current.replay&&current.replay.issues.length>0&&<ul>{current.replay.issues.map(issue=><li key={issue.field+issue.code}>{Object.hasOwn(g.fields,issue.field)?g.fields[issue.field as keyof typeof g.fields][0]:issue.field}: {issue.code==='MISSING'?g.missing:issue.code==='ORDER'?g.order:issue.code==='HORIZON'?g.horizon:g.calculation}</li>)}</ul>}
   <div className="oe-guide-actions"><button type="button" data-oe-project-apply disabled={status!=='READY'||busy||current.draft.revision!==active.revision} onClick={apply}>{t.apply}</button><button type="button" data-oe-project-save disabled={!current.document||busy} onClick={save}>{t.save}</button><button type="button" data-oe-project-resume disabled={busy} onClick={resume}>{t.resume}</button><button type="button" data-oe-project-export disabled={!current.document||status==='INVALID'||busy} onClick={exportFile}>{t.export}</button></div>
  </section>
  <details data-oe-project-provenance><summary>{t.sources}</summary><p>{t.claims}</p>{doc.sources.map(s=><article key={s.id} className="oe-project-source"><h4>{s.title}</h4><p>{s.kind} · {s.publisher||'—'} · {s.period||'—'} · {s.geography||'—'}</p><p>{s.licence||'—'}</p><p>{s.note}</p>{s.url&&<a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>}</article>)}{current.replay?.status==='READY'&&<p>{t.executed}: {current.replay.modelRun.executed.join(', ')||'—'} · {t.reused}: {current.replay.modelRun.reused.join(', ')||'—'}</p>}</details>
  <div className="oe-project-import"><label htmlFor="oe-project-import-file">{t.import}</label><input id="oe-project-import-file" type="file" accept=".openenviro" data-oe-project-import-file disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void importFile(file)}}/></div>
  {imported&&<section className="oe-guide-body oe-project-import-preview" data-oe-project-import-preview="NOT_APPLIED" data-integrity={imported.integrity} data-result-status={imported.resultStatus} data-live-status={imported.liveStatus} data-project-id={imported.document.id} data-project-revision={imported.document.revision} data-parameter-count={PROJECT_PARAMETER_KEYS.length}><h4>{t.importTitle}</h4><p>{imported.document.title} · {imported.document.location.city} · {imported.document.location.country}</p><p>{t.integrity}</p><p>{imported.liveStatus==='READY'?t.ready:imported.liveStatus==='MISSING_INPUT'?t.missing:t.invalid}</p><p>{t.claims}</p>
   <details data-oe-project-import-details><summary>{t.sources}</summary><dl className="oe-project-import-values">{PROJECT_PARAMETER_KEYS.map(key=>{const p=imported.document.parameters[key];return <div key={key} data-oe-project-import-parameter={key} data-value={p.value===null?'null':p.value} data-source={p.source}><dt>{g.fields[key][0]} ({PROJECT_PARAMETERS[key].unit})</dt><dd>{p.value===null?g.missing:String(p.value)} · {p.source} · {p.sourceId??'—'}</dd></div>})}</dl>{imported.document.sources.map(s=><article className="oe-project-source" key={s.id}><h4>{s.id} · {s.title}</h4><p>{s.publisher||'—'} · {s.period||'—'} · {s.geography||'—'}</p><p>{s.licence||'—'}</p><p>{s.note}</p>{s.url&&<a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>}</article>)}</details>
   <div className="oe-guide-actions"><button type="button" data-oe-project-import-apply disabled={imported.liveStatus!=='READY'||busy||imported.expectedRevision!==active.revision} onClick={applyImport}>{t.importApply}</button>{imported.liveStatus!=='READY'&&<button type="button" data-oe-project-import-edit disabled={busy} onClick={editImport}>{t.importEdit}</button>}<button type="button" data-oe-project-import-cancel onClick={()=>{importSequence.current++;setImported(null)}}>{t.cancel}</button></div></section>}
  {failure&&<p role="alert" data-oe-project-error>{failure}</p>}{notice&&<p role="status">{notice}</p>}
  <p className="oe-guide-foot">{t.local}</p>
 </dialog>
}
