import {lazy,Suspense,useState,useSyncExternalStore} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
const MrfLab=lazy(()=>import('./MrfLab'))
const copy={
 en:['Material recovery facility','Open MRF calculations','Follow each material through capacity, separation, product quality and an explicit landfill alternative.','The MRF laboratory could not load. Reload the application and try again.'],
 tr:['Malzeme geri kazanım tesisi','MRF hesaplarını aç','Her malzemeyi kapasite, ayrıştırma, ürün kalitesi ve açık depolama alternatifi boyunca izleyin.','MRF laboratuvarı yüklenemedi. Uygulamayı yeniden yükleyip tekrar deneyin.'],
 de:['Materialrückgewinnungsanlage','MRF-Berechnungen öffnen','Verfolgen Sie jedes Material durch Kapazität, Trennung, Produktqualität und eine explizite Deponiealternative.','Das MRF-Labor konnte nicht geladen werden. Laden Sie die Anwendung neu.']
}
export default function MrfLabEntry(){
 const {mrf}=useCityWorkspace(),t=copy[useOpenEnviroLanguage()],requested=useSyncExternalStore(mrf.subscribeLoading,mrf.isRequested),[error,setError]=useState(false)
 return <section id="mrf-lab" className="calculator" aria-labelledby="oe-mrf-title"><h2 id="oe-mrf-title" tabIndex={-1}>{t[0]}</h2><p className="lab-description">{t[2]}</p>{!requested&&<button type="button" data-oe-mrf-open onClick={()=>{setError(false);void mrf.ensureLoaded().then(()=>document.getElementById('oe-mrf-title')?.focus({preventScroll:true})).catch(()=>setError(true))}}>{t[1]}</button>}{error&&<p role="alert">{t[3]}</p>}{requested&&<Suspense fallback={<p role="status">…</p>}><MrfLab/></Suspense>}</section>
}
