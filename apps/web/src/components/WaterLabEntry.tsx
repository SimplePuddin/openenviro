import {lazy,Suspense,useState,useSyncExternalStore} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
const WaterLab=lazy(()=>import('./WaterLab'))
const copy={
 en:{title:'Water balance and leachate',open:'Open water calculations',description:'Track water storage, pollutant loads and conceptual treatment across explicit calendar periods.',error:'The water laboratory could not load. Reload the application and try again.'},
 tr:{title:'Su dengesi ve sızıntı suyu',open:'Su hesaplarını aç',description:'Takvim dönemleri boyunca su stokunu, kirlilik yüklerini ve kavramsal arıtmayı inceleyin.',error:'Su laboratuvarı yüklenemedi. Uygulamayı yeniden yükleyip tekrar deneyin.'},
 de:{title:'Wasserbilanz und Sickerwasser',open:'Wasserberechnungen öffnen',description:'Verfolgen Sie Wasserspeicher, Schadstofffrachten und konzeptionelle Behandlung über Kalenderperioden.',error:'Das Wasserlabor konnte nicht geladen werden. Laden Sie die Anwendung neu.'}
}
export default function WaterLabEntry(){
 const {water}=useCityWorkspace(),t=copy[useOpenEnviroLanguage()],requested=useSyncExternalStore(water.subscribeLoading,water.isRequested),[error,setError]=useState(false)
 return <section id="water-lab" className="calculator" aria-labelledby="oe-water-title"><h2 id="oe-water-title" tabIndex={-1}>{t.title}</h2><p className="lab-description">{t.description}</p>
  {!requested&&<button type="button" data-oe-water-open onClick={()=>{setError(false);void water.ensureLoaded().then(()=>document.getElementById('oe-water-title')?.focus({preventScroll:true})).catch(()=>setError(true))}}>{t.open}</button>}
  {error&&<p role="alert">{t.error}</p>}{requested&&<Suspense fallback={<p role="status">…</p>}><WaterLab /></Suspense>}
 </section>
}
