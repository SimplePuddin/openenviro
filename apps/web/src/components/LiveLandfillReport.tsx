import { useRef, useState } from 'react'
import { useOpenEnviroLanguage, oeLocale } from '../i18n/languageStore'
import type { LiveLandfillRecord } from '../../../../packages/core/src/liveLandfillRecord'

export default function LiveLandfillReport({record}:{record:LiveLandfillRecord|null}) {
  const language=useOpenEnviroLanguage()
  const t=(en:string,tr:string,de:string)=>language==='tr'?tr:language==='de'?de:en
  const [error,setError]=useState(''),[busy,setBusy]=useState(false)
  const exportLock=useRef(false)
  const format=(n:number)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:3})
  const yes=(v:boolean|null)=>v===null?t('Not available','Mevcut değil','Nicht verfügbar'):v?t('Yes','Evet','Ja'):t('No','Hayır','Nein')
  async function download(type:'json'|'html') {
    if(!record||exportLock.current)return
    // Capture the exact record at the user's click; edits during loading do not change it.
    const snapshot=record
    exportLock.current=true;setBusy(true);setError('')
    let url:string|undefined,link:HTMLAnchorElement|undefined
    try {
      const {encodeLiveLandfillJson,encodeLiveLandfillHtml}=await import('../../../../packages/core/src/liveLandfillEncoding')
      const content=type==='json'?encodeLiveLandfillJson(snapshot):encodeLiveLandfillHtml(snapshot)
      url=URL.createObjectURL(new Blob([content],{type:type==='json'?'application/json;charset=utf-8':'text/html;charset=utf-8'}))
      link=document.createElement('a');link.href=url;link.download=`openenviro-current-landfill.${type}`;document.body.append(link);link.click();setError('')
    } catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{link?.remove();if(url){const release=url;window.setTimeout(()=>URL.revokeObjectURL(release),1000)}exportLock.current=false;setBusy(false)}
  }
  return <section className="formula-note" id="oe-live-landfill-report" aria-labelledby="oe-live-landfill-title">
    <h3 id="oe-live-landfill-title">{t('Report this exact landfill design','Bu depolama tasarımını raporla','Aktuellen Deponieentwurf berichten')}</h3>
    <p>{t('Exports current effective inputs, annual landfill intake and baseline capacity decisions. Unlike the city reference reports, this includes your current density, cover, reserve and geometry. Does not include gas, phase or stress results. HTML technical fields are English.','Güncel etkin girdileri, yıllık depolama miktarını ve temel kapasite kararlarını dışa aktarır. Şehir referans raporundan farklı olarak güncel yoğunluk, örtü, rezerv ve geometriyi içerir. Gaz, faz ve stres sonuçları dahil değildir. HTML teknik alanları İngilizcedir.','Exportiert aktuelle wirksame Eingaben, jährliche Deponiemengen und Kapazitätsentscheidungen einschließlich Dichte, Abdeckung, Reserve und Geometrie. Keine Gas-, Phasen- oder Stressergebnisse. HTML-Fachfelder sind Englisch.')}</p>
    {record?<div className="lab-grid" aria-live="polite" data-oe-live-status="READY">
      <div className="lab-stat"><small>{t('Occupied airspace','Gereken hacim','Beanspruchtes Volumen')}</small><h3 data-oe-live-occupied={record.summary.occupiedVolume}>{format(record.summary.occupiedVolume)} m³</h3></div>
      <div className="lab-stat"><small>{t('Gross capacity','Brüt kapasite','Bruttokapazität')}</small><h3 data-oe-live-gross={record.summary.grossVolume}>{format(record.summary.grossVolume)} m³</h3></div>
      <div className="lab-stat"><small>{t('Geometric capacity adequate','Geometrik kapasite yeterli','Geometrische Kapazität ausreichend')}</small><h3 data-oe-live-adequate={String(record.summary.capacityAdequate)}>{yes(record.summary.capacityAdequate)}</h3></div>
      <div className="lab-stat"><small>{t('Target reserve adequate','Hedef rezerv yeterli','Zielreserve ausreichend')}</small><h3 data-oe-live-reserve={String(record.summary.targetAdequate)}>{yes(record.summary.targetAdequate)}</h3></div>
    </div>:<p role="status" data-oe-live-status="INVALID">{t('Correct invalid inputs before exporting. No stale result is available.','Dışa aktarmadan önce geçersiz girdileri düzelt. Eski sonuç kullanılmaz.','Ungültige Eingaben vor Export korrigieren. Kein veraltetes Ergebnis.')}</p>}
    <div className="lab-actions"><button type="button" data-oe-live-download="json" disabled={!record||busy} onClick={()=>{void download('json')}}>{t('Download current JSON','Güncel JSON indir','Aktuelles JSON laden')}</button><button type="button" data-oe-live-download="html" disabled={!record||busy} onClick={()=>{void download('html')}}>{t('Download current HTML','Güncel HTML indir','Aktuelles HTML laden')}</button></div>
    <p>{t('Conceptual screening, not verified professional design. Export is local; it does not save or share a scenario.','Kavramsal ön değerlendirmedir, doğrulanmış profesyonel tasarım değildir. Yerel dışa aktarım senaryoyu kaydetmez veya paylaşmaz.','Konzeptionelle Vorprüfung, keine geprüfte Fachplanung. Lokaler Export speichert oder teilt kein Szenario.')}</p>
    {busy&&<p role="status">{t('Preparing the design captured when you clicked…','Tıkladığın anda alınan tasarım kaydı hazırlanıyor…','Der beim Klick erfasste Entwurf wird vorbereitet…')}</p>}
    {error&&<p role="alert" className="error-message">{error}</p>}
  </section>
}
