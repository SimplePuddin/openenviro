import {useState} from 'react';
import type {GasScenarioInput} from '../../../../packages/core/src/gasScenario';
import {useOpenEnviroLanguage} from '../i18n/languageStore';
import {sensitivityMetrics,sensitivityRanges,type SensitivityMetric} from '../gasSensitivityContract';
import DeferredToolDisclosure from './DeferredToolDisclosure';

const controlCopy = {
 en: {title:'Sensitivity & uncertainty',intro:'One-at-a-time deterministic scenarios, not confidence intervals or measured uncertainty. The model, applied inputs and saved records are unchanged.',metric:'Output indicator',range:'Relative input change',status:'Scientific reference discrepancy remains open (EPA LandGEM example).'},
 tr: {title:'Duyarlılık ve belirsizlik',intro:'Her seferinde bir varsayım değiştirilir. Bunlar güven aralığı veya ölçülmüş belirsizlik değildir. Model, uygulanan girdiler ve kayıtlar değişmez.',metric:'Sonuç göstergesi',range:'Göreli girdi değişimi',status:'Bilimsel referans farkı açık (EPA LandGEM örneği).'},
 de: {title:'Sensitivität und Unsicherheit',intro:'Deterministische Variation jeweils einer Annahme, keine Konfidenzintervalle oder gemessene Unsicherheit. Modell, Eingaben und gespeicherte Daten bleiben unverändert.',metric:'Ergebnisgröße',range:'Relative Eingabeänderung',status:'Wissenschaftliche Referenzabweichung offen (EPA-LandGEM-Beispiel).'},
} as const;
const metrics: Record<keyof typeof controlCopy, Record<SensitivityMetric,string>> = {
 en:{annualMethane:'Annual generated methane',peakMethane:'Peak annual generated methane',cumulativeMethane:'Cumulative modeled methane',annualElectricity:'Annual net electricity',annualClimate:'Annual net climate benefit'},
 tr:{annualMethane:'Yıllık üretilen metan',peakMethane:'En yüksek yıllık metan',cumulativeMethane:'Toplam modellenen metan',annualElectricity:'Yıllık net elektrik',annualClimate:'Yıllık net iklim faydası'},
 de:{annualMethane:'Jährliche Methanbildung',peakMethane:'Maximale jährliche Methanbildung',cumulativeMethane:'Kumuliertes modelliertes Methan',annualElectricity:'Jährlicher Nettostrom',annualClimate:'Jährlicher Netto-Klimanutzen'}
};
const loadPanel=()=>import('./GasSensitivityPanel');
/** The small input contract exists on every valid gas scenario, even after an
 * invalid/valid transition or an archive apply/undo. Only computation and the
 * result presentation are deferred. Closing the disclosure preserves state. */
export default function GasSensitivityDisclosure({input,year}:{input:GasScenarioInput;year:number}){
 const language=useOpenEnviroLanguage(),t=controlCopy[language];
 const [metric,setMetric]=useState<SensitivityMetric>('annualMethane');
 const [percent,setPercent]=useState(20);
 const leading=<>
  <p className="oe-sensitivity-note">{t.intro}</p>
  <p className="oe-sensitivity-warning">{t.status} <a href="https://github.com/SimplePuddin/openenviro/blob/main/docs/models/landgem-reference.md" target="_blank" rel="noreferrer">EPA / LandGEM</a></p>
  <div className="oe-sensitivity-controls">
   <div><label htmlFor="gas-sensitivity-metric">{t.metric}</label><select id="gas-sensitivity-metric" value={metric} onChange={e=>setMetric(e.target.value as SensitivityMetric)}>{sensitivityMetrics.map(m=><option key={m} value={m}>{metrics[language][m]}</option>)}</select></div>
   <div><label htmlFor="gas-sensitivity-range">{t.range}</label><select id="gas-sensitivity-range" value={percent} onChange={e=>setPercent(Number(e.target.value))}>{sensitivityRanges.map(p=><option key={p} value={p}>±{p}%</option>)}</select></div>
  </div>
 </>;
 return <DeferredToolDisclosure id="gas-sensitivity" className="formula-note oe-sensitivity" label={t.title} load={loadPanel} leading={leading} panelProps={{input,year,metric,percent}}/>;
}
