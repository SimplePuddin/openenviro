import {useState} from 'react'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import LocalizedNumberInput from './LocalizedNumberInput'
import MunicipalObserved from './MunicipalObserved'
import {parseCanonicalEngineeringNumber} from '../../../../packages/core/src/localizedNumber'
import {municipalRecord,MUNICIPAL_SOURCE,type MunicipalAssumptions} from '../../../../packages/core/src/municipalReference'
const defaultDraft={totalTonnes:'100000',landfillShareOfNotRecycled:'10',density:'0.8',cover:'20',reserve:'20'}
const fields:[keyof MunicipalAssumptions,[string,string,string]][]=[
 ['totalTonnes',['Assumed annual household mass (t)','Varsayılan yıllık evsel atık (t)','Angenommene Jahresmasse (t)']],
 ['landfillShareOfNotRecycled',['Assumed landfill share of non-recycled (%)','Geri dönüştürülmeyenin varsayılan depolama payı (%)','Angenommener Deponieanteil des nicht recycelten Abfalls (%)']],
 ['density',['Assumed density (0.1–3 t/m³)','Varsayılan yoğunluk (0,1–3 t/m³)','Angenommene Dichte (0,1–3 t/m³)']],
 ['cover',['Cover / waste volume (%)','Örtü / atık hacmi (%)','Abdeckung / Abfallvolumen (%)']],
 ['reserve',['Reserve / occupied volume (%)','Rezerv / dolu hacim (%)','Reserve / beanspruchtes Volumen (%)']]
]
export default function MunicipalReference(){
 const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
 const [enabled,setEnabled]=useState(false),[draft,setDraft]=useState(defaultDraft)
 const base=municipalRecord(),n=base.normalized
 let record:ReturnType<typeof municipalRecord>|null=base
 if(enabled){try{const value=(k:keyof MunicipalAssumptions)=>parseCanonicalEngineeringNumber(draft[k]);record=municipalRecord({totalTonnes:value('totalTonnes'),landfillShareOfNotRecycled:value('landfillShareOfNotRecycled')/100,density:value('density'),cover:value('cover')/100,reserve:value('reserve')/100})}catch{record=null}}
 const fmt=(v:number)=>v.toLocaleString(oeLocale(),{maximumFractionDigits:2})
 function download(){if(!record)return;const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json;charset=utf-8'})),a=document.createElement('a');try{a.href=url;a.download='openenviro-milton-keynes-reference.json';document.body.append(a);a.click()}finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}}
 return <details className="formula-note oe-municipal" data-oe-municipal><summary>{t('Real data case — Milton Keynes 2024/25','Gerçek veri vakası — Milton Keynes 2024/25','Realer Datenfall — Milton Keynes 2024/25')}</summary>
  <div data-oe-municipal-status={record?'READY':'INVALID'}>
   <MunicipalObserved/>
   <h3>{t('Rounded Table 6 illustration','Yuvarlatılmış Tablo 6 gösterimi','Veranschaulichung mit gerundeter Tabelle 6')}</h3>
   <p>{t('Household waste (ex-NI 192), 1 April 2024–31 March 2025. Defra, Table 6, published 31 March 2026.','Evsel atık (ex-NI 192), 1 Nisan 2024–31 Mart 2025. Defra, Tablo 6, yayın 31 Mart 2026.','Haushaltsabfall (ex-NI 192), 1. April 2024–31. März 2025. Defra, Tabelle 6, 31. März 2026.')}</p>
   <p>{t('Reported recycling including reuse and organic recycling','Yayımlanan geri dönüşüm (yeniden kullanım ve organik geri dönüşüm dahil)','Gemeldetes Recycling einschließlich Wiederverwendung und organischem Recycling')}: <strong data-oe-municipal-recycling={MUNICIPAL_SOURCE.recyclingPercent}>{fmt(MUNICIPAL_SOURCE.recyclingPercent)}%</strong>. {t('Organic share of recycling','Geri dönüştürülen miktarın organik payı','Organischer Anteil des Recyclings')}: <strong data-oe-municipal-organic-share={MUNICIPAL_SOURCE.organicShareOfRecyclingPercent}>{fmt(MUNICIPAL_SOURCE.organicShareOfRecyclingPercent)}%</strong>.</p>
   <h3>{t('Calculated per 100 t (not observed tonnage)','100 ton başına hesap (ölçülmüş tonaj değil)','Berechnet pro 100 t (keine gemessene Menge)')}</h3>
   <div className="oe-policy-bar" aria-hidden="true"><span className="oe-policy-flow-0" style={{width:`${n.nonOrganic}%`}}/><span className="oe-policy-flow-1" style={{width:`${n.organic}%`}}/><span className="oe-municipal-unassigned" style={{width:`${n.notRecycled}%`}}/></div>
   <p>{t('Non-organic recycling/reuse','Organik olmayan geri dönüşüm/yeniden kullanım','Nicht organisches Recycling/Wiederverwendung')}: <strong data-oe-municipal-nonorganic={n.nonOrganic}>{fmt(n.nonOrganic)} t</strong> · {t('Organic recycling','Organik geri dönüşüm','Organisches Recycling')}: <strong data-oe-municipal-organic={n.organic}>{fmt(n.organic)} t</strong> · {t('Not recycled','Geri dönüştürülmeyen','Nicht recycelt')}: <strong data-oe-municipal-residual={n.notRecycled}>{fmt(n.notRecycled)} t</strong>.</p>
   <p data-oe-municipal-landfill="UNKNOWN">{t('This original rounded Table 6 extract retains null annual and landfill tonnes. Verified workbook tonnes are reported above under their own scopes. Non-recycled waste is not automatically landfill, and organic recycling is not finished compost.','Bu özgün, yuvarlatılmış Tablo 6 özeti yıllık tonajı ve depolama tonajını null olarak korur. Doğrulanan çalışma kitabı tonajları yukarıda kendi kapsamlarıyla verilmiştir. Geri dönüştürülmeyen atık otomatik olarak depolama, organik geri dönüşüm de nihai kompost değildir.','Dieser ursprüngliche gerundete Auszug aus Tabelle 6 behält null für Jahres- und Deponiemengen. Geprüfte Tabellenmengen stehen oben mit ihrer jeweiligen Abgrenzung. Nicht recycelt bedeutet nicht automatisch Deponierung; organisches Recycling ist kein fertiger Kompost.')}</p>
   <p><a href={MUNICIPAL_SOURCE.url} target="_blank" rel="noreferrer">{t('Official source — Table 6','Resmî kaynak — Tablo 6','Amtliche Quelle — Tabelle 6')}</a> · <a href={MUNICIPAL_SOURCE.licenceUrl} target="_blank" rel="noreferrer">Open Government Licence v3.0</a></p>
   <p>{MUNICIPAL_SOURCE.attribution}</p>
   <button type="button" data-oe-municipal-toggle aria-pressed={enabled} onClick={()=>setEnabled(v=>!v)}>{enabled?t('Disable hypothetical scenario','Varsayımsal senaryoyu kapat','Hypothetisches Szenario ausschalten'):t('Explore a hypothetical scenario','Varsayımsal senaryoyu incele','Hypothetisches Szenario untersuchen')}</button>
   {enabled&&<fieldset><legend>{t('Hypothetical assumptions — not Milton Keynes observations','Varsayımlar — Milton Keynes ölçümü değil','Hypothetische Annahmen — keine Messwerte')}</legend><div className="lab-grid">{fields.map(([key,labels])=><div key={key}><label htmlFor={`oe-municipal-${key}`}>{t(...labels)}</label><LocalizedNumberInput id={`oe-municipal-${key}`} value={draft[key]} onValueChange={value=>setDraft(old=>({...old,[key]:value}))}/></div>)}</div>
   {record?.scenario?<div data-oe-municipal-scenario><p>{t('Assumed landfill mass','Varsayımsal depolama kütlesi','Angenommene Deponiemasse')}: <strong data-oe-municipal-mass={record.scenario.landfill}>{fmt(record.scenario.landfill)} t</strong></p><p>{t('Occupied airspace','Dolu hacim','Beanspruchtes Volumen')}: <strong data-oe-municipal-volume={record.scenario.occupiedVolume}>{fmt(record.scenario.occupiedVolume)} m³</strong> · {t('Target with reserve','Rezerv dahil hedef','Ziel mit Reserve')}: <strong data-oe-municipal-target={record.scenario.targetAirspace}>{fmt(record.scenario.targetAirspace)} m³</strong>.</p><p>{t('No site capacity decision: no measured geometry.','Saha kapasite kararı yok: ölçülmüş geometri yok.','Keine Standortentscheidung: keine gemessene Geometrie.')}</p></div>:<p role="alert">{t('Correct the assumptions (mass 0–1 billion tonnes, shares 0–100%, density 0.1–3). No scenario result or download.','Varsayımları düzelt (kütle 0–1 milyar ton, paylar %0–100, yoğunluk 0,1–3). Senaryo sonucu ve indirme yok.','Annahmen korrigieren (Masse 0–1 Mrd. t, Anteile 0–100%, Dichte 0,1–3). Kein Ergebnis oder Download.')}</p>}</fieldset>}
   <button type="button" data-oe-municipal-download disabled={!record} onClick={download}>{t('Download original rounded-reference JSON (v1)','Özgün yuvarlatılmış referans JSON indir (v1)','Ursprüngliches gerundetes Referenz-JSON laden (v1)')}</button>
  </div>
 </details>
}
