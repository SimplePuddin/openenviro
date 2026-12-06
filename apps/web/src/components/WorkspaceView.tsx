import type {ReactNode} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import type {PageId} from '../focusedWorkspace'
import {workspaceLinks} from '../workspaceNavigation'
import '../focusedWorkspace.css'

const copy={
 en:{view:'Workspace view',continuous:'All labs',focused:'Focused pages',hint:'Only the selected workspace is visible. All lab inputs stay in memory.',current:'Current workspace',home:'Overview',flow:'Open material flow explorer →'},
 tr:{view:'Çalışma alanı görünümü',continuous:'Tüm laboratuvarlar',focused:'Odaklanmış sayfalar',hint:'Yalnızca seçili çalışma alanı görünür. Laboratuvar girdileri bellekte korunur.',current:'Etkin çalışma alanı',home:'Genel bakış',flow:'Malzeme akış inceleyicisini aç →'},
 de:{view:'Arbeitsbereichsansicht',continuous:'Alle Labore',focused:'Fokussierte Seiten',hint:'Nur der ausgewählte Arbeitsbereich ist sichtbar. Laboreingaben bleiben im Speicher.',current:'Aktiver Arbeitsbereich',home:'Übersicht',flow:'Materialfluss-Explorer öffnen →'},
} as const
export function WorkspaceViewControls({focused,page,onChange}:{focused:boolean;page:PageId;onChange:(next:boolean)=>void}){
 const language=useOpenEnviroLanguage(),t=copy[language],title=workspaceLinks(language,false).find(x=>x.id===page)?.title??t.home
 return <section className="oe-view-controls" aria-label={t.view}><div><small>{t.current}</small><strong data-oe-view-current>{title}</strong></div><div className="oe-view-switch" role="group" aria-label={t.view}><button type="button" data-oe-view="all" aria-pressed={!focused} onClick={()=>onChange(false)}>{t.continuous}</button><button type="button" data-oe-view="focused" aria-pressed={focused} onClick={()=>onChange(true)}>{t.focused}</button></div>{page==='overview'&&<a className="oe-flow-jump" href="#oe-material-flow">{t.flow}</a>}{focused&&<p>{t.hint}</p>}</section>
}
export function WorkspacePage({page,hidden,children}:{page:PageId;hidden:boolean;children:ReactNode}){return <div className="oe-route-page" data-oe-page={page} hidden={hidden}>{children}</div>}
