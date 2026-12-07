import {useEffect,useState,type ComponentType} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
const incoming=()=>window.location.hash.startsWith('#oe-policy-v1.')||window.location.hash.startsWith('#oe-policy-v2.')||window.location.hash==='#oe-policy-comparison'
export default function PolicyComparisonEntry(){
 const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
 const [open,setOpen]=useState(incoming),[Panel,setPanel]=useState<ComponentType|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0)
 useEffect(()=>{const update=()=>{if(incoming())setOpen(true)};window.addEventListener('hashchange',update);window.addEventListener('popstate',update);return()=>{window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update)}},[])
 useEffect(()=>{if(!open||Panel)return;let active=true;void import('./PolicyComparison').then(m=>{if(active)setPanel(()=>m.default)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false}},[open,Panel,attempt])
 return <section className="calculator" id="oe-policy-comparison" aria-labelledby="oe-policy-heading">
  <h2 id="oe-policy-heading">{t('Compare two waste policies','İki atık politikasını karşılaştır','Zwei Abfallstrategien vergleichen')}</h2>
  <p>{t('Try the synthetic 100,000-person case: 40,734 tonnes less landfill over five years. Change the assumptions and see when the capacity decision changes.','100.000 kişilik sentetik örneği dene: beş yılda 40.734 ton daha az depolama. Varsayımları değiştir ve kapasite kararının ne zaman değiştiğini gör.','Synthetisches Beispiel mit 100.000 Personen: 40.734 Tonnen weniger Deponierung in fünf Jahren. Annahmen ändern und Kapazitätsentscheidung prüfen.')}</p>
  <div className="lab-actions"><button type="button" data-oe-policy-open aria-expanded={open} aria-controls="oe-policy-body" onClick={()=>{setFailed(false);setOpen(v=>!v)}}>{open?t('Close comparison','Karşılaştırmayı kapat','Vergleich schließen'):t('Open A/B comparison','A/B karşılaştırmasını aç','A/B-Vergleich öffnen')}</button></div>
  <div id="oe-policy-body" hidden={!open}>{Panel?<Panel/>:open?<p role="status">{failed?<>{t('Could not load comparison.','Karşılaştırma yüklenemedi.','Vergleich konnte nicht geladen werden.')} <button type="button" onClick={()=>{setFailed(false);setAttempt(v=>v+1)}}>{t('Retry','Tekrar dene','Erneut versuchen')}</button></>:t('Loading local comparison…','Yerel karşılaştırma yükleniyor…','Lokaler Vergleich wird geladen…')}</p>:null}</div>
 </section>
}
