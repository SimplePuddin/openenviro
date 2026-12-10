import { useState } from 'react';
import type { GasScenarioInput } from '../../../../packages/core/src/gasScenario';
import { useOpenEnviroLanguage, oeLocale } from '../i18n/languageStore';
import { analyzeGasSensitivity, sensitivityAxis, sensitivityCsv, sensitivityJson, sensitivityUnit, type SensitivityMetric, type SensitivityParameter, type SensitivityReport } from '../gasSensitivity';

const copy = {
 en: {run:'Run analysis',export:'Download CSV',json:'Download reproducibility JSON',privacy:'JSON includes all current gas inputs and material labels; review before sharing.',baseline:'Baseline',parameter:'Input assumption',low:'Lower input',high:'Higher input',span:'Output span',clipped:'Bounded to 100%',unavailable:'Unavailable',stale:'Inputs or inspection year changed. Run again for the current scenario.',invalid:'Analysis unavailable for these inputs.',axis:'Common output scale, centered on baseline. Bars represent the lower-input and higher-input runs, not a probability distribution.',notes:'Zero inputs remain zero. Fractions are capped at 100%. In Buswell mode the same relative change is applied to each material moisture or biodegradation fraction; the wet masses and dry elemental fractions are held fixed. This is not a moisture-to-decay-rate model. Waste mass is varied as an imposed intake schedule, not a feasible capacity redesign.',year:'Inspection year',full:'Full modeled period',unit:'Unit',table:'Scenario outputs (full precision in exports)',down:'Lower-input output',up:'Higher-input output'},
 tr: {run:'Analizi çalıştır',export:'CSV indir',json:'Tekrar üretim JSON indir',privacy:'JSON tüm güncel gaz girdilerini ve malzeme adlarını içerir; paylaşmadan önce inceleyin.',baseline:'Referans',parameter:'Girdi varsayımı',low:'Düşük girdi',high:'Yüksek girdi',span:'Sonuç açıklığı',clipped:'%100 ile sınırlandı',unavailable:'Hesaplanamadı',stale:'Girdiler veya inceleme yılı değişti. Güncel senaryo için yeniden çalıştır.',invalid:'Bu girdilerle analiz yapılamıyor.',axis:'Referans merkezli ortak sonuç ölçeği. Çubuklar düşük ve yüksek girdi denemeleridir; olasılık dağılımı değildir.',notes:'Sıfır girdiler sıfır kalır. Kesirler %100 ile sınırlanır. Buswell modunda her malzemenin nem veya biyobozunurluk kesri aynı göreli oranda değişir; yaş kütleler ve kuru bazda element kesirleri sabit tutulur. Bu bir nem-bozunma hızı modeli değildir. Atık miktarı bir kabul takvimi olarak değiştirilir; kapasitenin yeterli olduğu varsayılmaz.',year:'İnceleme yılı',full:'Tüm modellenen dönem',unit:'Birim',table:'Senaryo sonuçları (dosyalarda tam hassasiyet)',down:'Düşük girdi sonucu',up:'Yüksek girdi sonucu'},
 de: {run:'Analyse starten',export:'CSV herunterladen',json:'Reproduzierbarkeits-JSON herunterladen',privacy:'JSON enthält alle aktuellen Gaseingaben und Materialnamen; vor dem Teilen prüfen.',baseline:'Basiswert',parameter:'Eingabeannahme',low:'Niedrige Eingabe',high:'Hohe Eingabe',span:'Ergebnisspanne',clipped:'Auf 100 % begrenzt',unavailable:'Nicht verfügbar',stale:'Eingaben oder Betrachtungsjahr geändert. Analyse erneut starten.',invalid:'Analyse für diese Eingaben nicht verfügbar.',axis:'Gemeinsame, um den Basiswert zentrierte Skala. Balken zeigen die niedrige und hohe Eingabe, keine Wahrscheinlichkeitsverteilung.',notes:'Nullwerte bleiben null. Anteile sind auf 100 % begrenzt. Im Buswell-Modus wird die Feuchte oder der biologisch abbaubare Anteil jedes Materials relativ gleich verändert; Nassmassen und trockene Elementanteile bleiben konstant. Kein Feuchte-Abbauraten-Modell. Abfallmassen werden als vorgegebener Annahmeplan variiert, nicht als Kapazitätsnachweis.',year:'Betrachtungsjahr',full:'Gesamter Modellzeitraum',unit:'Einheit',table:'Szenarioergebnisse (volle Genauigkeit im Export)',down:'Ergebnis niedriger Eingabe',up:'Ergebnis hoher Eingabe'}
} as const;
const parameters: Record<keyof typeof copy, Record<SensitivityParameter,string>> = {
 en:{decayRate:'Decay rate k',methanePotential:'Manual methane potential L₀',wasteMass:'All annual intake masses',collection:'Methane collection fraction',moisture:'Sample moisture (grouped)',biodegradation:'Sample biodegradation (grouped)'},
 tr:{decayRate:'Bozunma katsayısı k',methanePotential:'Manuel metan potansiyeli L₀',wasteMass:'Tüm yıllık kabul kütleleri',collection:'Metan toplama kesri',moisture:'Numune nemi (grup)',biodegradation:'Numune biyobozunurluğu (grup)'},
 de:{decayRate:'Abbaurate k',methanePotential:'Manuelles Methanpotenzial L₀',wasteMass:'Alle jährlichen Annahmemassen',collection:'Methanerfassungsanteil',moisture:'Probenfeuchte (Gruppe)',biodegradation:'Bioabbaubarer Anteil (Gruppe)'}
};


export default function GasSensitivityPanel({input,year,metric,percent}:{input:GasScenarioInput;year:number;metric:SensitivityMetric;percent:number}) {
 const language=useOpenEnviroLanguage(), t=copy[language];
 const [attempt,setAttempt]=useState<{signature:string;report:SensitivityReport|null}|null>(null);
 const signature=JSON.stringify([input,year,metric,percent]);
 const report=attempt?.signature===signature?attempt.report:null;
 const stale=attempt!==null&&attempt.signature!==signature;
 const invalid=attempt?.signature===signature&&!report;
 const axis=report?sensitivityAxis(report):null;
 const number=(n:number|null)=>n===null?t.unavailable:new Intl.NumberFormat(oeLocale(),{maximumSignificantDigits:12}).format(n);
 const run=()=>{try{setAttempt({signature,report:analyzeGasSensitivity(input,year,metric,percent)})}catch{setAttempt({signature,report:null})}};
 const download=(format:'csv'|'json')=>{
   if(!report)return;
   const url=URL.createObjectURL(new Blob([format==='csv'?sensitivityCsv(report):sensitivityJson(input,report)],{type:format==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download=`openenviro-gas-sensitivity-${report.year}.${format}`;
   document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <>
   <div className="lab-actions"><button type="button" id="gas-sensitivity-run" onClick={run}>{t.run}</button></div>
   <p className="oe-sensitivity-note">{t.notes}</p>
   {stale&&<p role="status" data-oe-sensitivity-stale>{t.stale}</p>}
   {invalid&&<p role="alert">{t.invalid}</p>}
   {report&&axis&&<div role="region" aria-label={t.table} data-oe-sensitivity-results data-baseline={report.baseline} data-year={report.year} data-metric={report.metric}>
     <div className="oe-sensitivity-top"><div><small>{t.baseline} · {metric==='peakMethane'||metric==='cumulativeMethane'?t.full:`${t.year} ${year}`}</small><strong>{number(report.baseline)} <small>{sensitivityUnit(metric)}</small></strong></div><div className="oe-sensitivity-exports"><button type="button" id="gas-sensitivity-csv" onClick={()=>download('csv')}>{t.export}</button><button type="button" id="gas-sensitivity-json" onClick={()=>download('json')}>{t.json}</button></div></div>
     <p className="oe-sensitivity-note">{t.axis}</p><p className="oe-sensitivity-note">{t.privacy}</p>
     <div className="oe-sensitivity-legend"><span>{t.down}</span><span>{t.up}</span></div>
     <div className="oe-sensitivity-chart" aria-hidden="true">{report.rows.map(r=><div className="oe-sensitivity-row" key={r.parameter}>
       <div className="oe-sensitivity-label">{parameters[language][r.parameter]}</div>
       <svg viewBox="0 0 100 18" preserveAspectRatio="none" focusable="false">
         <line x1="50" x2="50" y1="0" y2="18" className="oe-sensitivity-zero" vectorEffect="non-scaling-stroke"/>
         {r.low.value!==null&&<rect x={Math.min(50,axis(r.low.value))} y="1" width={Math.abs(axis(r.low.value)-50)} height="7" className="oe-sensitivity-low"/>}
         {r.high.value!==null&&<rect x={Math.min(50,axis(r.high.value))} y="10" width={Math.abs(axis(r.high.value)-50)} height="7" className="oe-sensitivity-high"/>}
       </svg>
       <div className="oe-sensitivity-values"><span>{number(r.low.value)}</span><span>{number(r.high.value)}</span></div>
     </div>)}</div>
     <div className="allocation-table-wrapper" role="region" aria-label={t.table} tabIndex={0}><table className="allocation-table"><caption>{t.table} · {sensitivityUnit(metric)}</caption><thead><tr><th scope="col">{t.parameter}</th><th scope="col">{t.low}</th><th scope="col">{t.high}</th><th scope="col">{t.span}</th></tr></thead><tbody>{report.rows.map(r=><tr key={r.parameter} data-oe-sensitivity-parameter={r.parameter} data-low={r.low.value??''} data-high={r.high.value??''}><th scope="row">{parameters[language][r.parameter]}</th><td>{number(r.low.value)}{r.low.clipped&&<small className="oe-sensitivity-clip">{t.clipped}</small>}</td><td>{number(r.high.value)}{r.high.clipped&&<small className="oe-sensitivity-clip">{t.clipped}</small>}</td><td>{number(r.impact)}</td></tr>)}</tbody></table></div>
   </div>}
 </>;
}
