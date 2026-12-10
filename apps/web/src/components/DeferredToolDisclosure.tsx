import {useEffect,useState,type ComponentType,type ReactNode} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'

type Props<P extends object>={id:string;className:string;label:string;load:()=>Promise<{default:ComponentType<P>}>;panelProps:P;panelKey?:string;leading?:ReactNode}
/** Load a local advanced tool only after its native disclosure is opened.
 * Keep the loaded tool mounted across closing/reopening, retaining drafts.
 * Offline precaching still includes every production asset. */
export default function DeferredToolDisclosure<P extends object>({id,className,label,load,panelProps,panelKey,leading}:Props<P>){
 const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
 const [requested,setRequested]=useState(false),[Panel,setPanel]=useState<ComponentType<P>|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0)
 useEffect(()=>{
  if(!requested||Panel)return
  let active=true
  void load().then(module=>{if(active)setPanel(()=>module.default)}).catch(()=>{if(active)setFailed(true)})
  return()=>{active=false}
 },[requested,Panel,load,attempt])
 return <details id={id} className={className} onToggle={e=>{if(e.currentTarget.open)setRequested(true)}}>
  <summary>{label}</summary>
  {leading}
  {Panel?<Panel key={panelKey} {...panelProps}/>:requested?<div role={failed?'alert':'status'}>{failed?<>{t('Could not load the local tool. Retry or reload the page.','Yerel araç yüklenemedi. Tekrar deneyin veya sayfayı yenileyin.','Lokales Werkzeug konnte nicht geladen werden. Erneut versuchen oder Seite neu laden.')} <button type="button" onClick={()=>{setFailed(false);setAttempt(n=>n+1)}}>{t('Retry','Tekrar dene','Erneut versuchen')}</button></>:t('Loading local tool…','Yerel araç yükleniyor…','Lokales Werkzeug wird geladen…')}</div>:null}
 </details>
}
