import {lazy,Suspense,useRef,useState} from 'react'
import type {CityScenario} from '../../../../packages/core/src/cityScenario'
import type {ProjectDocument} from '../../../../packages/core/src/projectDocument'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
const EngineeringWorkspace=lazy(()=>import('./EngineeringWorkspace'))
export type EngineeringWorkspaceActions={onApply:(scenario:CityScenario,document:ProjectDocument,expectedRevision:number,commitModels:(city:()=>()=>void)=>void)=>boolean}
export default function EngineeringWorkspaceEntry(props:EngineeringWorkspaceActions){
 const language=useOpenEnviroLanguage(),[loaded,setLoaded]=useState(false),[open,setOpen]=useState(0),trigger=useRef<HTMLButtonElement>(null)
 const label=language==='tr'?'Bağlı mühendislik projesini aç':language==='de'?'Verknüpftes Ingenieurprojekt öffnen':'Open connected engineering project'
 return <><button type="button" ref={trigger} data-oe-engineering-open aria-haspopup="dialog" onClick={()=>{setLoaded(true);setOpen(n=>n+1)}}>{label}</button>{loaded&&<Suspense fallback={<p role="status">…</p>}><EngineeringWorkspace {...props} openRequest={open} onClose={()=>trigger.current?.focus({preventScroll:true})}/></Suspense>}</>
}
