import { useEffect, useRef, useState } from 'react'
import { SYNTHETIC_PROFILES, type SyntheticProfileId } from '../../../../packages/core/src/projectStarter'
import type { CityScenario } from '../../../../packages/core/src/cityScenario'
import { PROJECT_PARAMETER_KEYS, type ProjectParameter } from '../../../../packages/core/src/projectContracts'
import { IDENTITY_FIELDS, SCHEDULE_FIELDS, WASTE_FIELDS, newGuidedDraft, changeGuidedIdentity, changeGuidedNumber, guidedNumber, guidedPreview, guidedStepForIssue, guidedDisplayUnit } from '../guidedProject'
import { guidedCopy, guidedUnitLabel } from '../guidedProjectCopy'
import { useOpenEnviroLanguage, oeLocale } from '../i18n/languageStore'
import LocalizedNumberInput, { LocalizedNumberHint } from './LocalizedNumberInput'
import './guidedProject.css'

type Props={onApply:(scenario:CityScenario)=>boolean}
/** Native dialog isolates draft and focus. No storage or automatic apply. */
export default function GuidedProject({onApply}:Props){
 const language=useOpenEnviroLanguage(), t=guidedCopy(language)
 const [step,setStep]=useState(0),[draft,setDraft]=useState(()=>newGuidedDraft('guided-project')),[failure,setFailure]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{if(dialog.current?.open)heading.current?.focus({preventScroll:true})},[step])
 const preview=step===4?guidedPreview(draft):null
 const assumptions=PROJECT_PARAMETER_KEYS.filter(key=>!draft.edited[key]&&draft.original.parameters[key].source==='synthetic').length
 const start=(profile?:SyntheticProfileId)=>{setDraft(newGuidedDraft('guided-'+globalThis.crypto.randomUUID(),profile));setFailure(false);setStep(1)}
 const close=()=>dialog.current?.close()
 const restart=()=>{if(window.confirm(t.restartConfirm)){setDraft(newGuidedDraft('guided-project'));setFailure(false);setStep(0)}}
 const apply=()=>{
  const p=guidedPreview(draft);if(p.status!=='READY')return
  try{if(!onApply(p.scenario))return;setDraft(newGuidedDraft('guided-project'));setFailure(false);setStep(0);close()}catch{setFailure(true)}
 }
 const format=(n:number)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:2})
 const numeric=(key:ProjectParameter)=>{
  const id='oe-guide-'+key,n=guidedNumber(draft,key),source=n.code==='MISSING'?t.missing:n.code==='INVALID'?t.invalid:!draft.edited[key]&&draft.original.parameters[key].source==='synthetic'?t.assumption:t.user
  return <div className="oe-guide-field" key={key}><label htmlFor={id}>{t.fields[key][0]} ({guidedUnitLabel(language,guidedDisplayUnit(key))})</label><LocalizedNumberInput id={id} value={draft.raw[key]} onValueChange={value=>{setDraft(old=>changeGuidedNumber(old,key,value));setFailure(false)}} aria-invalid={n.code!==null} aria-describedby={id+'-help'}/><p id={id+'-help'}>{t.fields[key][1]} <strong>{source}</strong></p></div>
 }
 return <>
  <div className="oe-guide-entry"><div><h3>{t.title}</h3><p>{t.intro}</p></div><button type="button" ref={trigger} data-oe-guided-open onClick={()=>{if(dialog.current&&!document.querySelector('dialog[open]'))dialog.current.showModal()}} aria-haspopup="dialog">{step===0?t.open:t.resume}</button></div>
  <dialog id="oe-guided-project" ref={dialog} className="oe-guide-dialog" aria-labelledby="oe-guide-title" onClose={()=>trigger.current?.focus({preventScroll:true})}>
   <div className="oe-guide-header"><div><p>OPENENVIRO / {step+1} / 5</p><h3 ref={heading} id="oe-guide-title" tabIndex={-1}>{t.steps[step]}</h3></div><button type="button" data-oe-guided-close onClick={close}>{t.close}</button></div>
   <div className="oe-guide-progress" aria-hidden="true">{t.steps.map((name,i)=><span key={name} data-active={i<=step}/>)}</div>
   {step===0?<div className="oe-guide-body"><p>{t.intro}</p><button type="button" data-oe-guided-blank onClick={()=>start()}>{t.blank}</button><h4>{t.synthetic}</h4><div className="oe-guide-profiles">{SYNTHETIC_PROFILES.map((profile,i)=><button key={profile.id} type="button" data-oe-guided-profile={profile.id} onClick={()=>start(profile.id)}><strong>{t.profileNames[i]}</strong><span>{profile.population.toLocaleString(oeLocale())}</span></button>)}</div></div>:<>
   <div className="oe-guide-body" data-oe-guided-step={step}>
    {step===1&&IDENTITY_FIELDS.map(key=>{const id='oe-guide-'+key;return <div className="oe-guide-field" key={key}><label htmlFor={id}>{t.fields[key][0]}</label><input id={id} value={draft.identity[key]} maxLength={120} onChange={e=>{const value=e.target.value;setDraft(old=>changeGuidedIdentity(old,key,value));setFailure(false)}} aria-invalid={!draft.identity[key].trim()} aria-describedby={id+'-help'}/><p id={id+'-help'}>{t.fields[key][1]}</p></div>})}
    {step===2&&<><LocalizedNumberHint/><div className="oe-guide-fields">{SCHEDULE_FIELDS.map(numeric)}</div></>}
    {step===3&&<><LocalizedNumberHint/><div className="oe-guide-fields">{WASTE_FIELDS.map(numeric)}</div></>}
    {preview&&<div data-oe-guided-preview={preview.status} aria-live="polite">
      {preview.status==='READY'?<><h4>{t.ready}</h4><p>{preview.scenario.name} · {preview.scenario.designYear}</p><p>{t.assumption}: {assumptions} · {t.user}: {PROJECT_PARAMETER_KEYS.length-assumptions}</p><dl className="oe-guide-results">{(['population','dailyGenerated','annualGenerated','annualLandfill','lifetimeLandfill','operatingYears'] as const).map((key,i)=><div key={key}><dt>{t.results[i]}</dt><dd data-oe-guide-result={key} data-value={preview.summary[key]}>{format(preview.summary[key])}</dd></div>)}</dl><details><summary>{t.source}</summary><p>{preview.scenario.provenance.note}</p></details></>:<><h4>{t.notReady}</h4><ul>{preview.issues.map(({field,code})=>{const target=guidedStepForIssue(field),fieldLabel=Object.hasOwn(t.fields,field)?t.fields[field as keyof typeof t.fields][0]:field;return <li key={field+code}>{code==='ORDER'?t.order:code==='HORIZON'?t.horizon:code==='CALCULATION'?t.calculation:`${fieldLabel}: ${code==='MISSING'?t.missing:t.invalid}`} {target<4&&<button type="button" onClick={()=>setStep(target)}>{t.steps[target]}</button>}</li>})}</ul></>}
     <p>{t.scope}</p>
    </div>}
    {failure&&<p role="alert">{t.failure}</p>}
   </div>
   <div className="oe-guide-actions"><button type="button" data-oe-guided-restart onClick={restart}>{t.restart}</button>{step>1&&<button type="button" data-oe-guided-back onClick={()=>setStep(s=>s-1)}>{t.previous}</button>}{step<4?<button type="button" data-oe-guided-next onClick={()=>setStep(s=>s+1)}>{t.next}</button>:<button type="button" data-oe-guided-apply disabled={preview?.status!=='READY'} onClick={apply}>{t.apply}</button>}</div>
   </>}
   <p className="oe-guide-foot">{t.local}</p>
  </dialog>
 </>
}
