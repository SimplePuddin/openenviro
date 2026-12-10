import type { ReactNode } from 'react'
import type { FieldState } from '../cityFormPresentation'
import { cityFormCopy } from '../cityFormCopy'
import { useOpenEnviroLanguage } from '../i18n/languageStore'
import './engineeringField.css'
/** A shared label, description and optional state/source; inputs retain their own model-specific contracts. */
export default function EngineeringField({id,label,unit,help,state,sourceTitle,children}:{id:string;label:string;unit?:string;help:string;state?:FieldState;sourceTitle?:string;children:ReactNode}){
  const t=cityFormCopy(useOpenEnviroLanguage())
  return <div className="oe-parameter-field" data-oe-parameter-field={id} data-oe-field-state={state}>
    <label htmlFor={id}>{label}{unit&&<span className="oe-parameter-unit"> ({unit})</span>}</label>
    {children}
    <p id={id+'-help'} className="oe-parameter-help">{help}</p>
    {state&&<p id={id+'-source'} className="oe-parameter-source">{t.states[state]}{sourceTitle&&<> · {sourceTitle}</>}</p>}
  </div>
}
