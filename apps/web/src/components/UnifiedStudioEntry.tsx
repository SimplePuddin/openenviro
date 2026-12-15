import { lazy, Suspense, useRef, useState } from 'react'
import { useOpenEnviroLanguage } from '../i18n/languageStore'
import type { ProjectWorkspaceActions } from './ProjectWorkspaceEntry'
const UnifiedStudio=lazy(()=>import('./UnifiedStudio'))
export default function UnifiedStudioEntry(props:ProjectWorkspaceActions){
 const language=useOpenEnviroLanguage(),[open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null)
 const text=language==='tr'?['Karar stüdyosu','Mevcut şehir projesini incele, alternatifleri karşılaştır ve değişiklikleri onayla.','Stüdyoyu aç']:language==='de'?['Entscheidungsstudio','Aktuelles Stadtprojekt prüfen, Alternativen vergleichen und Änderungen freigeben.','Studio öffnen']:['Decision studio','Review the active city project, compare alternatives and approve changes.','Open studio']
 return <><section id="oe-unified-entry" tabIndex={-1} className="oe-guide-entry"><div><p className="eyebrow">OPENENVIRO / STUDIO</p><h3>{text[0]}</h3><p>{text[1]}</p></div><button type="button" ref={trigger} data-oe-unified-open aria-haspopup="dialog" disabled={open} onClick={()=>setOpen(true)}>{text[2]} →</button></section>{open&&<Suspense fallback={<p role="status">…</p>}><UnifiedStudio {...props} onClose={()=>{setOpen(false);requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))}}/></Suspense>}</>
}
