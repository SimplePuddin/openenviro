import { useEffect, useRef, useState } from 'react'
import { SYNTHETIC_PROFILES, type SyntheticProfileId,type ProjectDraft } from '../../../../packages/core/src/projectStarter'
import type { CityScenario } from '../../../../packages/core/src/cityScenario'
import { PROJECT_PARAMETER_KEYS, type ProjectParameter } from '../../../../packages/core/src/projectContracts'
import { IDENTITY_FIELDS, SCHEDULE_FIELDS, WASTE_FIELDS, newGuidedDraft, changeGuidedIdentity, changeGuidedNumber, guidedNumber, guidedPreview, guidedStepForIssue, guidedDisplayUnit,guidedProjectDraft,guidedRecyclingTrial,recyclingTrialExample } from '../guidedProject'
import { guidedCopy, guidedUnitLabel } from '../guidedProjectCopy'
import { useOpenEnviroLanguage, oeLocale } from '../i18n/languageStore'
import LocalizedNumberInput, { LocalizedNumberHint } from './LocalizedNumberInput'
import './guidedProject.css'
import {parseGuidedCheckpoint,type GuidedCheckpoint} from '../guidedCheckpoint'
import {readCheckpoint,writeRevisionCheckpoint,GUIDED_CHECKPOINT_KEY,type Checkpoint} from '../localProjectCheckpoint'
import {projectWorkspaceCopy} from '../projectWorkspaceCopy'
import {displayDecimalDraft} from '../../../../packages/core/src/localizedNumber'

type Props={onApply:(scenario:CityScenario,draft:ProjectDraft)=>boolean;openRequest:number;onClose:()=>void}
/** Native dialog isolates draft and focus; checkpoints never apply automatically. */
export default function GuidedProject({onApply,openRequest,onClose}:Props){
 const language=useOpenEnviroLanguage(), t=guidedCopy(language)
 const c=projectWorkspaceCopy(language)
 const [step,setStep]=useState(0),[draft,setDraft]=useState(()=>newGuidedDraft('guided-project')),[failure,setFailure]=useState(false)
 const [storageMessage,setStorageMessage]=useState('')
 const [trialRaw,setTrialRaw]=useState<string|null>(null),trialStart=useRef<HTMLButtonElement>(null)
 const [checkpoint,setCheckpoint]=useState<Checkpoint<GuidedCheckpoint>|null>(()=>{try{return readCheckpoint(localStorage,GUIDED_CHECKPOINT_KEY,parseGuidedCheckpoint)}catch{return null}}),[saving,setSaving]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{if(openRequest&&dialog.current&&!dialog.current.open&&!document.querySelector('dialog[open]'))dialog.current.showModal()},[openRequest])
 useEffect(()=>{if(dialog.current?.open)heading.current?.focus({preventScroll:true})},[step])
 const preview=step===4?guidedPreview(draft):null
 const trial=preview?.status==='READY'&&trialRaw!==null?guidedRecyclingTrial(draft,trialRaw):null
 const assumptions=PROJECT_PARAMETER_KEYS.filter(key=>!draft.edited[key]&&draft.original.parameters[key].source==='synthetic').length
 const start=(profile?:SyntheticProfileId)=>{setDraft(newGuidedDraft('guided-'+globalThis.crypto.randomUUID(),profile));setFailure(false);setTrialRaw(null);setStep(1)}
 const close=()=>dialog.current?.close()
 const restart=()=>{if(window.confirm(t.restartConfirm)){setDraft(newGuidedDraft('guided-project'));setFailure(false);setTrialRaw(null);setStep(0)}}
 const apply=()=>{
  const p=guidedPreview(draft);if(p.status!=='READY')return
  try{if(!onApply(p.scenario,guidedProjectDraft(draft)))return;setDraft(newGuidedDraft('guided-project'));setFailure(false);setTrialRaw(null);setStep(0);close()}catch{setFailure(true)}
 }
 const saveDraft=async()=>{if(saving)return;setSaving(true);setStorageMessage('');try{setCheckpoint(await writeRevisionCheckpoint(localStorage,GUIDED_CHECKPOINT_KEY,checkpoint,{kind:'openenviro-guided-draft',schemaVersion:1,step,draft},parseGuidedCheckpoint));setStorageMessage(c.draftSaved)}catch{setStorageMessage(c.saveFailure)}finally{setSaving(false)}}
 const resumeDraft=()=>{try{const saved=readCheckpoint(localStorage,GUIDED_CHECKPOINT_KEY,parseGuidedCheckpoint);setCheckpoint(saved);if(!saved.value){setStorageMessage(c.empty);return}setDraft(saved.value.draft);setStep(saved.value.step);setFailure(false);setTrialRaw(null);setStorageMessage(c.resumed)}catch{setStorageMessage(c.failure)}}
 const discardTrial=()=>{setTrialRaw(null);trialStart.current?.focus()}
 const format=(n:number)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:2})
 const numeric=(key:ProjectParameter)=>{
  const id='oe-guide-'+key,n=guidedNumber(draft,key),source=n.code==='MISSING'?t.missing:n.code==='INVALID'?t.invalid:!draft.edited[key]&&draft.original.parameters[key].source==='synthetic'?t.assumption:t.user
  return <div className="oe-guide-field" key={key}><label htmlFor={id}>{t.fields[key][0]} ({guidedUnitLabel(language,guidedDisplayUnit(key))})</label><LocalizedNumberInput id={id} value={draft.raw[key]} onValueChange={value=>{setDraft(old=>changeGuidedNumber(old,key,value));setFailure(false)}} aria-invalid={n.code!==null} aria-describedby={id+'-help'}/><p id={id+'-help'}>{t.fields[key][1]} <strong>{source}</strong></p></div>
 }
 return <>
  <dialog id="oe-guided-project" ref={dialog} className="oe-guide-dialog" aria-labelledby="oe-guide-title" onClose={onClose}>
   <div className="oe-guide-header"><div><p>OPENENVIRO / {step+1} / 5</p><h3 ref={heading} id="oe-guide-title" tabIndex={-1}>{t.steps[step]}</h3></div><button type="button" data-oe-guided-close onClick={close}>{t.close}</button></div>
   <div className="oe-guide-progress" aria-hidden="true">{t.steps.map((name,i)=><span key={name} data-active={i<=step}/>)}</div>
   {step===0?<div className="oe-guide-body"><p>{t.intro}</p><button type="button" data-oe-guided-blank onClick={()=>start()}>{t.blank}</button><h4>{t.synthetic}</h4><div className="oe-guide-profiles">{SYNTHETIC_PROFILES.map((profile,i)=><button key={profile.id} type="button" data-oe-guided-profile={profile.id} onClick={()=>start(profile.id)}><strong>{t.profileNames[i]}</strong><span>{profile.population.toLocaleString(oeLocale())}</span></button>)}</div></div>:<>
   <div className="oe-guide-body" data-oe-guided-step={step}>
    {step===1&&IDENTITY_FIELDS.map(key=>{const id='oe-guide-'+key;return <div className="oe-guide-field" key={key}><label htmlFor={id}>{t.fields[key][0]}</label><input id={id} value={draft.identity[key]} maxLength={120} onChange={e=>{const value=e.target.value;setDraft(old=>changeGuidedIdentity(old,key,value));setFailure(false)}} aria-invalid={!draft.identity[key].trim()} aria-describedby={id+'-help'}/><p id={id+'-help'}>{t.fields[key][1]}</p></div>})}
    {step===2&&<><LocalizedNumberHint/><div className="oe-guide-fields">{SCHEDULE_FIELDS.map(numeric)}</div></>}
    {step===3&&<><LocalizedNumberHint/><div className="oe-guide-fields">{WASTE_FIELDS.map(numeric)}</div></>}
    {preview&&<div data-oe-guided-preview={preview.status} aria-live="polite">
      {preview.status==='READY'?<><h4>{t.ready}</h4><p>{preview.scenario.name} · {preview.scenario.designYear}</p><p>{t.assumption}: {assumptions} · {t.user}: {PROJECT_PARAMETER_KEYS.length-assumptions}</p><dl className="oe-guide-results">{(['population','dailyGenerated','annualGenerated','annualLandfill','lifetimeLandfill','operatingYears'] as const).map((key,i)=><div key={key}><dt>{t.results[i]}</dt><dd data-oe-guide-result={key} data-value={preview.summary[key]}>{format(preview.summary[key])}</dd></div>)}</dl><details data-oe-guided-inputs><summary>{t.reviewInputs}</summary><dl className="oe-guide-input-review">{PROJECT_PARAMETER_KEYS.map(key=><div key={key} data-oe-guided-input={key}><dt>{t.fields[key][0]} ({guidedUnitLabel(language,guidedDisplayUnit(key))})</dt><dd>{displayDecimalDraft(draft.raw[key],language)} · {!draft.edited[key]&&draft.original.parameters[key].source==='synthetic'?t.assumption:t.user}</dd></div>)}</dl><p>{preview.scenario.provenance.note}</p></details>
       <section className="oe-guide-trial" aria-labelledby="oe-guide-trial-title">
        <h4 id="oe-guide-trial-title">{t.trialTitle}</h4><p>{t.trialHelp}</p><p>{t.trialCurrent}: <strong>{displayDecimalDraft(draft.raw.recyclingFraction,language)} %</strong></p>
        <button type="button" ref={trialStart} data-oe-guided-trial-start onClick={()=>setTrialRaw(recyclingTrialExample(draft))}>{t.trialExample}</button>
        {trialRaw!==null&&<>
         <div className="oe-guide-field"><label htmlFor="oe-guide-trial-share">{t.trialShare}</label><LocalizedNumberInput id="oe-guide-trial-share" value={trialRaw} onValueChange={setTrialRaw} aria-invalid={trial?.status!=='READY'} aria-describedby="oe-guide-trial-status"/><p id="oe-guide-trial-status" role="status">{trial?.status==='MISSING'?t.missing:trial?.status==='INVALID'?t.invalid:t.ready}</p></div>
         {trial?.status==='READY'&&<dl className="oe-guide-results" aria-live="polite">{([['annual',3,trial.annual,trial.annualDelta],['lifetime',4,trial.lifetime,trial.lifetimeDelta]] as const).map(([key,i,value,delta])=><div key={key}><dt>{t.trialAlternative}: {t.results[i]}</dt><dd data-oe-guided-trial-result={key} data-value={value} data-delta={delta}>{format(value)}</dd><p>{t.trialDifference}: {delta>0?'+':''}{format(delta)}</p></div>)}</dl>}
         <div className="oe-guide-actions"><button type="button" data-oe-guided-trial-use disabled={trial?.status!=='READY'||!trial.changed} onClick={()=>{if(trial?.status==='READY'&&trial.changed){setDraft(trial.draft);discardTrial()}}}>{t.trialUse}</button><button type="button" data-oe-guided-trial-discard onClick={discardTrial}>{t.trialDiscard}</button></div>
        </>}
       </section></>:<><h4>{t.notReady}</h4><ul>{preview.issues.map(({field,code})=>{const target=guidedStepForIssue(field),fieldLabel=Object.hasOwn(t.fields,field)?t.fields[field as keyof typeof t.fields][0]:field;return <li key={field+code}>{code==='ORDER'?t.order:code==='HORIZON'?t.horizon:code==='CALCULATION'?t.calculation:`${fieldLabel}: ${code==='MISSING'?t.missing:t.invalid}`} {target<4&&<button type="button" onClick={()=>setStep(target)}>{t.steps[target]}</button>}</li>})}</ul></>}
     <p>{t.scope}</p>
    </div>}
    {failure&&<p role="alert">{t.failure}</p>}
   </div>
   <div className="oe-guide-actions"><button type="button" data-oe-guided-restart onClick={restart}>{t.restart}</button>{step>1&&<button type="button" data-oe-guided-back onClick={()=>setStep(s=>s-1)}>{t.previous}</button>}{step===1&&assumptions>0&&<button type="button" data-oe-guided-quick-review onClick={()=>setStep(4)}>{t.quickReview}</button>}{step<4?<button type="button" data-oe-guided-next onClick={()=>setStep(s=>s+1)}>{t.next}</button>:<button type="button" data-oe-guided-apply disabled={preview?.status!=='READY'} onClick={apply}>{t.apply}</button>}</div>
   </>}
   <div className="oe-guide-actions"><button type="button" data-oe-guided-save disabled={saving} onClick={saveDraft}>{c.draftSave}</button><button type="button" data-oe-guided-resume-saved disabled={saving} onClick={resumeDraft}>{c.draftResume}</button></div>
   {storageMessage&&<p role="status">{storageMessage}</p>}
   <p className="oe-guide-foot">{c.draftLocal}</p>
  </dialog>
 </>
}
