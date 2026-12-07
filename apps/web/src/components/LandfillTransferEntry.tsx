import {useEffect,useState,type ComponentType} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import type {LiveLandfillRecord} from '../../../../packages/core/src/liveLandfillRecord'
const incoming=()=>window.location.hash.startsWith('#oe-landfill-v1.')
export default function LandfillTransferEntry({record}:{record:LiveLandfillRecord|null}){
  const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
  const [open,setOpen]=useState(incoming),[Panel,setPanel]=useState<ComponentType<{record:LiveLandfillRecord|null}>|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0)
  useEffect(()=>{const load=()=>{if(incoming())setOpen(true)};window.addEventListener('hashchange',load);window.addEventListener('popstate',load);return()=>{window.removeEventListener('hashchange',load);window.removeEventListener('popstate',load)}},[])
  useEffect(()=>{
    if(!open||Panel)return
    let active=true
    void import('./LandfillTransfer').then(m=>{if(active)setPanel(()=>m.default)}).catch(()=>{if(active)setFailed(true)})
    return()=>{active=false}
  },[open,Panel,attempt])
  return <div>
    <div className="lab-actions"><button type="button" data-oe-landfill-transfer-open aria-expanded={open} aria-controls="oe-landfill-transfer" onClick={()=>{setFailed(false);setOpen(v=>!v)}}>{open?t('Close design transfer','Tasarım aktarımını kapat','Entwurfsübertragung schließen'):t('Open or share a design','Tasarım aç veya paylaş','Entwurf öffnen oder teilen')}</button></div>
    <div id="oe-landfill-transfer" hidden={!open}>{Panel?<Panel record={record}/>:open?<p role="status">{failed?<>{t('Could not load design tools.','Tasarım araçları yüklenemedi.','Entwurfswerkzeuge konnten nicht geladen werden.')} <button type="button" onClick={()=>{setFailed(false);setAttempt(v=>v+1)}}>{t('Retry','Tekrar dene','Erneut versuchen')}</button></>:t('Loading local design tools…','Yerel tasarım araçları yükleniyor…','Lokale Entwurfswerkzeuge werden geladen…')}</p>:null}</div>
  </div>
}
