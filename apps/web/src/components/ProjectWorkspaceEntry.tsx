import {lazy,Suspense,useRef,useState} from 'react'
import type {CityScenario} from '../../../../packages/core/src/cityScenario'
import type {ProjectDocument} from '../../../../packages/core/src/projectDocument'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import './projectEntry.css'
const ProjectWorkspace=lazy(()=>import('./ProjectWorkspace'))
export type ProjectWorkspaceActions={onApply:(scenario:CityScenario,document:ProjectDocument,expectedRevision:number)=>boolean;onNavigate:(direction:'undo'|'redo',expectedRevision:number)=>boolean}
export default function ProjectWorkspaceEntry(props:ProjectWorkspaceActions){
 const language=useOpenEnviroLanguage(),[loaded,setLoaded]=useState(false),[open,setOpen]=useState(0),trigger=useRef<HTMLButtonElement>(null)
 const title=language==='tr'?'Ortak proje kaydı':language==='de'?'Gemeinsamer Projektdatensatz':'Shared project record'
 const label=language==='tr'?'Proje kaydını aç':language==='de'?'Projektdatensatz öffnen':'Open project record'
 return <><div className="oe-project-entry"><h3>{title}</h3><button type="button" ref={trigger} data-oe-project-open aria-haspopup="dialog" onClick={()=>{setLoaded(true);setOpen(x=>x+1)}}>{label}</button></div>{loaded&&<Suspense fallback={<p role="status">…</p>}><ProjectWorkspace {...props} openRequest={open} onClose={()=>trigger.current?.focus({preventScroll:true})}/></Suspense>}</>
}
