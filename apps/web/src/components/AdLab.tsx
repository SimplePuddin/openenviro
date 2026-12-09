import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
import {captureAdWorkspacePreview} from '../adCapture'
import {adCopy,adFieldLabels} from '../adWorkspaceCopy'
import {adStreams,blankAdDraft,chooseAdManual,chooseAdStream,explicitAdExample,editAdField,changeAdFeedCount,evaluateAdDraft,inspectAdWorkspaceFile,exportAdWorkspace,projectAdDraft,adPathKey,type AdDraft,type AdEvaluation,type DraftValue,type DraftPath} from '../adWorkspace'
import type {AdInput} from '../../../../packages/core/src/anaerobicDigestion'
import example from '../../../../data/ad/glucose-synthetic.json'
import LocalizedNumberInput,{LocalizedNumberHint} from './LocalizedNumberInput'
import './adLab.css'

type Preview={kind:string;status:string;open:()=>AdDraft}
const json=(v:unknown)=>JSON.stringify(v,null,2)
function object(value:DraftValue):Record<string,DraftValue>{return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
export default function AdLab(){
 const language=useOpenEnviroLanguage(),t=adCopy[language],langIndex=language==='tr'?1:language==='de'?2:0,active=useCityWorkspace(),activeRef=useRef(active),sequence=useRef(0),busyRef=useRef(false),file=useRef<HTMLInputElement>(null)
 const [draft,setDraft]=useState<AdDraft>(()=>blankAdDraft()),[previous,setPrevious]=useState<AdDraft|null>(null),[preview,setPreview]=useState<Preview|null>(null),[evaluation,setEvaluation]=useState<AdEvaluation|null>(null),[water,setWater]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useLayoutEffect(()=>{activeRef.current=active},[active]);useEffect(()=>()=>{sequence.current++},[])
 const streams=useMemo(()=>adStreams(blankAdDraft(draft.base)),[draft.base]),settings=object(draft.settings),manual=settings.kind==='manual',body=object(manual?settings.input:settings.settings),rows=manual?body.feeds:settings.declarations
 const invalidate=()=>{sequence.current++;setPreview(null);setEvaluation(null);setError('')}
 const replace=(next:AdDraft)=>{invalidate();setPrevious(draft);setDraft(next)}
 const edit=(next:AdDraft)=>{invalidate();setPrevious(null);setDraft(next)}
 function action(fn:()=>void){try{fn()}catch(e){setError(e instanceof Error?e.message.slice(0,500):t.error)}}
 async function run(fn:(isCurrent:()=>boolean)=>Promise<void>){if(busyRef.current)return;busyRef.current=true;setBusy(true);setError('');const id=++sequence.current;try{await fn(()=>id===sequence.current)}catch(e){if(id===sequence.current)setError(e instanceof Error?e.message.slice(0,500):t.error)}finally{busyRef.current=false;setBusy(false)}}
 function capture(){setPreview(null);setEvaluation(null);void run(async current=>{const p=await captureAdWorkspacePreview(()=>activeRef.current,water,current);if(current()){const report=p.inspect();setPreview({kind:t.live,status:report.replay.scopes.mrf,open:()=>projectAdDraft(p.open())})}})}
 function inspect(){setPreview(null);setEvaluation(null);void run(async current=>{const selected=file.current?.files?.[0];if(!selected)throw new RangeError(t.fileChoose);if(selected.size>1048576)throw new RangeError('1 MiB');const bytes=new Uint8Array(await selected.arrayBuffer());if(!current())return;const report=await inspectAdWorkspaceFile(selected.name,bytes);if(current())setPreview({kind:report.kind,status:report.status,open:()=>structuredClone(report.draft)})})}
 function save(){if(!evaluation)return;void run(async current=>{const result=await exportAdWorkspace(evaluation);if(!current())return;const url=URL.createObjectURL(new Blob([Uint8Array.from(result.bytes)],{type:result.type})),a=document.createElement('a');a.href=url;a.download=result.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)})}
 function field(path:DraftPath,value:DraftValue){const key=String(path.at(-1)),spec=adFieldLabels[key],label=spec?spec[langIndex]+(spec[3]?' ('+spec[3]+')':''):key,id='oe-ad-'+path.join('-'),linkedId=key==='id'&&path[0]==='declarations';if(linkedId)return <p key={id}><strong>{String(value)}</strong></p>
  if(value&&typeof value==='object'&&!Array.isArray(value))return <fieldset key={id}><legend>{key==='substrate'?t.chemistry:key==='source'?t.source:label}</legend><div className="lab-grid">{Object.entries(value).map(([k,v])=>field([...path,k],v))}</div></fieldset>
  if(Array.isArray(value))return null
  const numeric=!!spec?.[3],select=key==='regime'||key==='kind',choices=key==='regime'?['MESOPHILIC','THERMOPHILIC']:['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'],display=String(value??''),change=(text:string)=>action(()=>edit(editAdField(draft,path,text,numeric)))
  return <div key={id}><label htmlFor={id}>{label}</label>{select?<select id={id} value={display} disabled={busy} onChange={e=>change(e.target.value)}><option value="">{t.select}</option>{choices.map(v=><option key={v} value={v}>{v}</option>)}</select>:numeric?<LocalizedNumberInput id={id} disabled={busy} value={draft.raw[adPathKey(path)]??display} onValueChange={change}/>:<input id={id} disabled={busy} value={display} maxLength={key==='id'?160:2000} onChange={e=>change(e.target.value)}/>}</div>
 }
 const result=evaluation?.result,metrics=result?[result.gas.methaneNm3PerDay,result.reactor.grossVolumeM3,result.energy.netElectricKwhPerDay,result.energy.netHeatKwhPerDay,result.digestate.wetKgPerDay]:[]
 return <div className="oe-ad-editor" data-oe-ad-workspace data-oe-ad-scope={draft.base?'V8':'independent'} aria-busy={busy}>
  <p>{t.scope}</p><div className="oe-guide-actions"><button type="button" data-oe-ad-reset disabled={busy} onClick={()=>replace(blankAdDraft())}>{t.reset}</button><button type="button" data-oe-ad-capture disabled={busy||active.state.mode!=='connected'} onClick={capture}>{t.capture}</button><button type="button" data-oe-ad-undo disabled={busy||!previous} onClick={()=>{if(previous){invalidate();setDraft(previous);setPrevious(null)}}}>{t.undo}</button></div>
  <label className="oe-ad-toggle"><input id="oe-ad-water" type="checkbox" checked={water} disabled={busy} onChange={e=>{invalidate();setWater(e.target.checked)}}/>{t.includeWater}</label>
  <label htmlFor="oe-ad-file">{t.file}</label><input ref={file} id="oe-ad-file" type="file" accept=".openenviro,.json" disabled={busy} onChange={invalidate}/><button type="button" data-oe-ad-inspect disabled={busy} onClick={inspect}>{t.inspect}</button>
  {preview&&<section className="formula-note" data-oe-ad-preview={preview.status}><h3>{preview.kind}</h3><p>{t.confirm} {t.status}: {preview.status}</p><button type="button" data-oe-ad-apply disabled={busy} onClick={()=>action(()=>{const next=preview.open();replace(next)})}>{t.review}</button><button type="button" disabled={busy} onClick={invalidate}>{t.cancel}</button></section>}
  <h3>{draft.base?t.detached:t.independent}</h3>{draft.base&&<p>{t.snapshotHint}</p>}
  <p>{t.selectSource}</p><div className="oe-guide-actions"><button type="button" data-oe-ad-manual disabled={busy} onClick={()=>replace(chooseAdManual(draft))}>{t.manual}</button><button type="button" data-oe-ad-example disabled={busy} onClick={()=>action(()=>replace(explicitAdExample(draft,example as AdInput)))}>{t.example}</button></div>
  {draft.base&&<><label htmlFor="oe-ad-stream">{t.stream}</label><select id="oe-ad-stream" value={settings.kind==='mrf-terminal'?String(settings.streamKey):''} disabled={busy||!streams.length} onChange={e=>{if(e.target.value)action(()=>replace(chooseAdStream(draft,e.target.value)))}}><option value="">{t.choose}</option>{streams.map(s=><option key={s.key} value={s.key}>{s.id} · {s.kind} · {s.wetMass} t / {s.periodDays} d</option>)}</select><details><summary>{t.streams}</summary><pre>{json(streams)}</pre></details></>}
  {draft.settings===null?<p>{t.noInput}</p>:<><p>{t.hint}</p><LocalizedNumberHint/><p data-oe-ad-provenance={draft.origin.status}>{t.status}: {draft.origin.status}</p><label htmlFor="oe-ad-note">{t.note}</label><input id="oe-ad-note" maxLength={2000} disabled={busy} value={draft.origin.note} onChange={e=>edit({...draft,origin:{status:'EDITED_ASSUMPTIONS',note:e.target.value}})}/>
   {Array.isArray(rows)&&rows.map((row,i)=><fieldset key={i}><legend>{manual?t.feed:t.declarations} {i+1}</legend><div className="lab-grid">{Object.entries(object(row)).map(([k,v])=>field(manual?['input','feeds',i,k]:['declarations',i,k],v))}</div>{manual&&<button type="button" disabled={busy||rows.length<=1} onClick={()=>action(()=>replace(changeAdFeedCount(draft,i)))}>{t.remove} {i+1}</button>}</fieldset>)}
   {manual&&<button type="button" data-oe-ad-add disabled={busy||!Array.isArray(rows)||rows.length>=30} onClick={()=>action(()=>replace(changeAdFeedCount(draft,null)))}>{t.add}</button>}
   <fieldset><legend>{t.params}</legend><div className="lab-grid">{Object.entries(body).filter(([k])=>k!=='feeds').map(([k,v])=>field([manual?'input':'settings',k],v))}</div></fieldset></>}
  <div className="oe-guide-actions"><button type="button" data-oe-ad-calculate disabled={busy||draft.settings===null} onClick={()=>{setPreview(null);setError('');setEvaluation(evaluateAdDraft(draft))}}>{t.calc}</button><button type="button" data-oe-ad-export disabled={busy||evaluation?.status!=='READY'} onClick={save}>{t.export}</button></div>
  {error&&<p role="alert" data-oe-ad-error>{t.error}: {error}</p>}{evaluation?<section data-oe-ad-result={evaluation.status}><h3>{t.result}</h3><p role="status">{evaluation.status==='READY'?t.ready:evaluation.status==='MISSING_INPUT'?t.missing:t.invalid} {evaluation.message}</p>{result&&<><div className="lab-grid">{metrics.map((v,i)=><div key={i} className="formula-note" data-oe-ad-metric={i} data-value={v}><strong>{v.toLocaleString(oeLocale(),{maximumSignificantDigits:12})}</strong><p>{t.metrics[i]}</p></div>)}</div><details><summary>{t.details}</summary><pre>{json(evaluation.project??result)}</pre></details></>}</section>:<p role="status">{t.dirty}</p>}
 </div>
}
