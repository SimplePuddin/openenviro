import {lazy,Suspense,useRef,useState} from 'react'
import type {CityScenario} from '../../../../packages/core/src/cityScenario'
import type {ProjectDraft} from '../../../../packages/core/src/projectStarter'
import {projectEntryCopy} from '../projectEntryCopy'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import './projectEntry.css'
const GuidedProject=lazy(()=>import('./GuidedProject'))
export default function GuidedProjectEntry({onApply}:{onApply:(scenario:CityScenario,draft:ProjectDraft)=>boolean}){
 const t=projectEntryCopy(useOpenEnviroLanguage()),[loaded,setLoaded]=useState(false),[open,setOpen]=useState(0),trigger=useRef<HTMLButtonElement>(null)
 return <><div id="oe-guided-start" tabIndex={-1} className="oe-guide-entry"><div><h3>{t.title}</h3><p>{t.intro}</p></div><button type="button" ref={trigger} data-oe-guided-open aria-haspopup="dialog" onClick={()=>{setLoaded(true);setOpen(x=>x+1)}}>{loaded?t.resume:t.open}</button></div>{loaded&&<Suspense fallback={<p role="status">…</p>}><GuidedProject onApply={onApply} openRequest={open} onClose={()=>trigger.current?.focus({preventScroll:true})}/></Suspense>}</>
}
